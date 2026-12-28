import { MAIN_TENANT_ID, storage } from '../../database/tenant-scope';
import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { CryptoService, EncryptedData } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { permissionOf } from '../tenants/tenant-access.service';
import { idsInPath } from '../../database/tenant-sites.service';
import { platformServiceArea } from '../tenants/permissions';
import { isOn, Item, listSummary } from './lists';
import { MOST_TEXTS, Texts, textsForLog, textsProblem } from './texts';
import { isMessageKey } from '../messages/catalog';
import type { Currency, Field, FieldInstructions, Language } from './starter-data';
import { countryName } from '../../common/countries';
import { LEGAL_VERSION } from '../auth/legal-version';
import { ADMIN_GROUPS, groupOf, LegalPage, SettingDefinition, SettingGroup, settingProblem, SETTINGS, TENANT_GROUPS } from './settings-catalog';

const CHANGED_CHANNEL = 'settings:changed';
/** Kept next to the settings, but nobody can edit it. */
const PAST_FIELDS = 'fields.past';
/** In case a message from Redis got lost. */
const RELOAD_MS = 60_000;

/** Areas in which a tenant that decided nothing gets what the platform has. */
const INHERITED = new Set<SettingGroup['area']>(['rules', 'fields', 'currencies', 'languages', 'messages', 'ai', 'signin']);

interface Saved {
  values: Map<string, unknown>;
  /** Saved keys that CRYPTO_MASTER_KEY does not open. */
  unreadable: Set<string>;
}

interface TenantSaved extends Saved {
  /** Groups for which it may use the platform's keys. */
  mayShare: Set<string>;
  /** What it is limited to from above; undefined: not limited. */
  allowedCurrencies?: string[];
  allowedCountries?: string[];
  allowedLanguages?: string[];
}

/** Kept with a tenant itself; see CompanyDto. */
export interface Company {
  legalName?: string;
  address?: string;
  phone?: string;
  contactEmail?: string;
  /** Country or state whose law applies. */
  law?: string;
  complaintsOfficer?: string;
}

interface Identity {
  name: string;
  company: Company;
  countries: string[];
}

export interface SignIn {
  password: boolean;
  google: boolean;
  emailCode: boolean;
  phone: boolean;
  /** Country codes; none: all. */
  phonePrefixes: string[];
  registration: boolean;
  /** Only people who were invited to manage a tenant can create an account. */
  byInvitation: boolean;
}

export interface SettingChange {
  setting: SettingDefinition;
  value: unknown;
}

/**
 * Settings that a super admin can change while the site runs (settings-catalog.ts),
 * stored in the table platform_settings.
 *
 * - Those with a `config` path are written into ConfigService, over the value
 *   from the environment. So payments, email and the rest read them as before.
 * - The others are read here with getBoolean, getNumber and getString. Those
 *   with an `area` are first looked up for the tenant of the moment.
 * - Those that tenants have for themselves (`forTenants`) are looked up in
 *   ConfigService for the tenant of the moment, every time they are read. So
 *   the code that uses a key cannot take the key of somebody else by mistake.
 *
 * Every process keeps its own copy and loads it again when Redis says that
 * something changed.
 */
@Injectable()
export class PlatformSettingsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PlatformSettingsService.name);
  private platform: Saved = { values: new Map(), unreadable: new Set() };
  private tenants = new Map<string, TenantSaved>();
  private identities = new Map<string, Identity>();
  /** When a tenant last changed a legal text of its own, by "tenant key". */
  private legalChanges = new Map<string, Date>();
  /** What people were last asked to accept again, by "tenant page". */
  private consentRequests = new Map<string, { version: string; createdAt: Date }>();
  /** Names of fields that a tenant showed once, for its old bookings. */
  private pastFields = new Map<string, Record<string, string>>();
  private readonly fromEnvironment = new Map<string, unknown>();
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private crypto: CryptoService,
    private redis: RedisService,
  ) {}

  /** This module is global, so it is ready before the modules that need the keys. */
  async onModuleInit() {
    for (const { config } of SETTINGS.values()) {
      if (config) this.fromEnvironment.set(config, this.config.get(config));
    }
    for (const group of TENANT_GROUPS) for (const setting of group.settings) this.lookUp(group, setting);
    const app = this.config.get<object>('app');
    if (app) {
      Object.defineProperties(app, {
        name: { configurable: true, get: () => this.identityOf(this.tenantOfTheMoment()).name },
        brandColor: { configurable: true, get: () => this.valueOf('brand.color') },
      });
    }
    await this.load();
  }

  onApplicationBootstrap() {
    this.redis
      .subscribe(CHANGED_CHANNEL, () => void this.load())
      .catch((error: Error) => this.logger.error(`Changed settings arrive up to a minute late: ${error.message}`));
    this.timer = setInterval(() => void this.load(), RELOAD_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async getBoolean(key: string, fallback: boolean): Promise<boolean> {
    const value = this.valueOf(key);
    return typeof value === 'boolean' ? value : fallback;
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const value = this.valueOf(key);
    return typeof value === 'number' ? value : fallback;
  }

  async getString(key: string, fallback: string): Promise<string> {
    const value = this.valueOf(key);
    return typeof value === 'string' && value ? value : fallback;
  }

  /** What was saved for the tenant of the moment, or for the platform where that counts for everybody. */
  private valueOf(key: string): unknown {
    const setting = SETTINGS.get(key);
    const tenantId = this.tenantOfTheMoment();
    if (!setting || tenantId === MAIN_TENANT_ID) return this.platform.values.get(key);
    const { area } = groupOf(setting);
    const own = area && this.savedOf(tenantId).values.get(key);
    return own ?? (area && !INHERITED.has(area) ? undefined : this.platform.values.get(key));
  }

  private tenantOfTheMoment() {
    return storage.getStore()?.tenantId ?? MAIN_TENANT_ID;
  }

  private identityOf(tenantId: string): Identity {
    const { name, company, countries } = this.identities.get(tenantId) ?? { name: '', company: {}, countries: [] };
    if (tenantId !== MAIN_TENANT_ID) return { name, company, countries };
    const saved = Object.fromEntries(Object.entries(company).filter(([, value]) => value));
    return { name, company: { ...this.config.get<Company>('legal'), ...saved }, countries };
  }

  /** What visitors of the tenant of the moment see on every page. */
  site() {
    const { name, company } = this.identityOf(this.tenantOfTheMoment());
    const { legalName, address, phone, contactEmail, law, complaintsOfficer } = company;
    const value = (key: string) => this.valueOrDefault(key);
    const isShown = ({ link }: { link?: unknown }) => typeof link !== 'string' || this.hasPage(link);
    return {
      name,
      color: value('brand.color') as string | null,
      logo: value('brand.logo') as string | null,
      logoHasName: value('brand.logo_has_name') as boolean,
      headline: value('brand.headline') as string,
      intro: value('brand.intro') as string,
      design: {
        font: value('design.font') as string,
        headingFont: value('design.heading_font') as string,
        corners: value('design.corners') as string,
        mode: value('design.mode') as string,
        homeLayout: value('design.home_layout') as string,
        picture: value('design.picture') as string | null,
      },
      fields: this.fields(),
      fieldNames: this.pastFieldNames(),
      currencies: this.currencies(),
      countries: this.countries(),
      languages: this.languages(),
      sections: (value('pages.sections') as Item[]).filter(isOn),
      menu: (value('pages.menu') as Item[]).filter(isShown),
      footer: (value('pages.footer') as Item[]).filter(isShown),
      company: { legalName, address, phone, contactEmail, law, complaintsOfficer },
    };
  }

  private valueOrDefault(key: string): unknown {
    return this.valueOf(key) ?? SETTINGS.get(key)!.default ?? null;
  }

  /** The fields that the tenant of the moment offers, in its order. */
  fields(): Field[] {
    return (this.valueOrDefault('fields.list') as Field[]).filter(isOn);
  }

  fieldIds(): string[] {
    return this.fields().map(({ id }) => id);
  }

  /** Refuses a field that is switched off, or does not have this function. */
  requireField(id: string, use?: 'booking' | 'aiChat'): Field {
    const field = this.fields().find((item) => item.id === id);
    if (!field || (use && field[use] === false)) throw new BadRequestException('This is not offered here at the moment');
    return field;
  }

  /** Also for one that is switched off or removed by now. */
  fieldName(id: string): string {
    return (this.valueOrDefault('fields.list') as Field[]).find((item) => item.id === id)?.name ?? this.pastFieldNames()[id] ?? id;
  }

  /** What to call the fields of old bookings. One that was never shown stays out: visitors can read this. */
  private pastFieldNames(): Record<string, string> {
    const tenantId = this.tenantOfTheMoment();
    const hasOwn = this.savedOf(tenantId).values.has('fields.list');
    const list = this.valueOrDefault('fields.list') as Field[];
    const past = { ...(!hasOwn && this.pastFields.get(MAIN_TENANT_ID)), ...this.pastFields.get(tenantId) };
    return Object.fromEntries(
      Object.entries(past).flatMap(([id, name]) => {
        const now = list.find((item) => item.id === id);
        return now && isOn(now) ? [] : [[id, now?.name ?? name]];
      }),
    );
  }

  /** Before the list of fields changes: remembers what the ones that were shown until now are called. */
  private async rememberFields(db: Prisma.TransactionClient, tenantId: string): Promise<void> {
    const isMain = tenantId === MAIN_TENANT_ID;
    const key = { in: ['fields.list', PAST_FIELDS] };
    const rows: Array<{ key: string; value: unknown }> = isMain ? await db.platformSetting.findMany({ where: { key } }) : await db.tenantSetting.findMany({ where: { tenantId, key } });
    const saved = (name: string) => rows.find((row) => row.key === name)?.value;
    const own = saved('fields.list') as Field[] | undefined;
    const past: Record<string, string> = {
      // Until now, those of the platform were its own too.
      ...(!own && this.pastFields.get(MAIN_TENANT_ID)),
      ...(saved(PAST_FIELDS) as Record<string, string> | undefined),
    };
    const list = own ?? (this.platformValue(SETTINGS.get('fields.list')!) as Field[]);
    const shown = list.filter((field) => isOn(field) || field.id in past);
    const value = { ...past, ...Object.fromEntries(shown.map(({ id, name }) => [id, name])) };
    if (isMain) await db.platformSetting.upsert({ where: { key: PAST_FIELDS }, update: { value }, create: { key: PAST_FIELDS, value } });
    else await db.tenantSetting.upsert({ where: { tenantId_key: { tenantId, key: PAST_FIELDS } }, update: { value }, create: { tenantId, key: PAST_FIELDS, value } });
  }

  private allCurrencies(): Currency[] {
    return this.valueOrDefault('currencies.list') as Currency[];
  }

  /** The currencies that prices can be in now. */
  currencies(): Currency[] {
    const list = this.allCurrencies().filter(isOn);
    const { allowedCurrencies } = this.savedOf(this.tenantOfTheMoment());
    if (!allowedCurrencies) return list;
    // The list may be that of the platform, or older than the limit.
    const usable = list.filter(({ code }) => allowedCurrencies.includes(code));
    return usable.length ? usable : allowedCurrencies.map((code) => this.currency(code));
  }

  currencyCodes(): string[] {
    return this.currencies().map(({ code }) => code);
  }

  /** The one for people from this country, or else the first. */
  defaultCurrency(country?: string | null): string {
    const currencies = this.currencies();
    const own = country ? currencies.find(({ countries }) => countries?.includes(country)) : undefined;
    // A list always has one; but the tenant may be allowed none at all.
    return (own ?? currencies[0] ?? this.allCurrencies()[0]).code;
  }

  requireCurrency(code: string): void {
    if (!this.currencyCodes().includes(code)) throw new BadRequestException(`Prices in ${code} are not offered here at the moment`);
  }

  /** What was decided about a currency, also when it is off: money that was earned in it is still paid out. */
  currency(code: string): Currency {
    return this.allCurrencies().find((item) => item.code === code) ?? { code };
  }

  /** Where the tenant of the moment works. None: everywhere. */
  countries(): string[] {
    const tenantId = this.tenantOfTheMoment();
    const { countries } = this.identityOf(tenantId);
    const { allowedCountries } = this.savedOf(tenantId);
    if (!allowedCountries) return countries;
    const usable = countries.filter((country) => allowedCountries.includes(country));
    return usable.length ? usable : allowedCountries;
  }

  /** Refuses a customer from where the tenant of the moment does not work. */
  requireCountry(country: string | null): void {
    const countries = this.countries();
    const isEverywhere = !countries.length && !this.savedOf(this.tenantOfTheMoment()).allowedCountries;
    if (isEverywhere || (country && countries.includes(country))) return;
    throw new BadRequestException(
      country ? `This is not offered in ${countryName(country)} at the moment` : 'Please choose your country in your settings first',
    );
  }

  /** What visitors can choose now; the first one is the default. */
  languages(): string[] {
    const list = (this.valueOrDefault('languages.list') as Language[]).filter(isOn).map(({ code }) => code);
    const { allowedLanguages } = this.savedOf(this.tenantOfTheMoment());
    if (!allowedLanguages?.length) return list;
    const usable = list.filter((code) => allowedLanguages.includes(code));
    return usable.length ? usable : allowedLanguages;
  }

  /** What somebody chose, while the site has it. */
  languageFor(choice: string | null | undefined): string {
    const languages = this.languages();
    return choice && languages.includes(choice) ? choice : languages[0];
  }

  /** The own words of the tenant of the moment, over those of the platform. */
  async texts(language: string): Promise<Record<string, string>> {
    const { own, platform } = await this.textsOf(this.tenantOfTheMoment(), language);
    return { ...platform, ...own };
  }

  /** The same for messages (messages/catalog.ts). */
  async messageTexts(language: string): Promise<Record<string, string>> {
    const { own, platform } = await this.textsOf(this.tenantOfTheMoment(), language, true);
    return { ...platform, ...own };
  }

  /** What the AI chat is told: by the tenant of the moment, and by the platform. */
  instructionsFor(field: string): { general: string | null; field: string | null; rules: string } {
    const own = (this.valueOrDefault('ai.fields') as FieldInstructions[]).find((item) => item.field === field);
    return { general: this.valueOrDefault('ai.instructions') as string | null, field: own?.instructions ?? null, rules: this.valueOrDefault('ai.rules') as string };
  }

  /** The texts of the website, or those of messages. */
  async textsOf(tenantId: string, language: string, ofMessages = false): Promise<{ own: Record<string, string>; platform: Record<string, string> }> {
    const rows = await this.prisma.platform.tenantTranslation.findMany({
      where: { language, tenantId: { in: [tenantId, MAIN_TENANT_ID] } },
      select: { tenantId: true, key: true, text: true },
    });
    const of = (id: string) => Object.fromEntries(rows.filter((row) => row.tenantId === id && isMessageKey(row.key) === ofMessages).map(({ key, text }) => [key, text]));
    return { own: of(tenantId), platform: tenantId === MAIN_TENANT_ID ? {} : of(MAIN_TENANT_ID) };
  }

  /** Refuses texts that cannot be right. */
  checkTexts(texts: unknown): Texts {
    const problem = textsProblem(texts);
    if (problem) throw new BadRequestException(problem);
    return texts as Texts;
  }

  /** What was there before, as a log may show it. */
  async savedTextsForLog(db: Prisma.TransactionClient, tenantId: string, texts: Texts): Promise<Record<string, unknown>> {
    const before: Texts = {};
    for (const [language, changes] of Object.entries(texts)) {
      const rows = await db.tenantTranslation.findMany({ where: { tenantId, language, key: { in: Object.keys(changes) } } });
      before[language] = Object.fromEntries(rows.map(({ key, text }) => [key, text]));
    }
    return textsForLog(before);
  }

  textsToLog(texts: Texts) {
    return textsForLog(texts);
  }

  /** The caller has checked who may do that. */
  async saveTexts(db: Prisma.TransactionClient, tenantId: string, texts: Texts): Promise<void> {
    for (const [language, changes] of Object.entries(texts)) {
      const updatedAt = new Date();
      await db.tenantTranslation.deleteMany({ where: { tenantId, language, key: { in: Object.keys(changes) } } });
      const data = Object.entries(changes).flatMap(([key, text]) => (text === null ? [] : [{ tenantId, language, key, text: text.trim(), updatedAt }]));
      await db.tenantTranslation.createMany({ data });
      if ((await db.tenantTranslation.count({ where: { tenantId, language } })) > MOST_TEXTS) throw new BadRequestException(`At most ${MOST_TEXTS} texts are possible`);
    }
  }

  hasTools(name: string): boolean {
    return this.fields().some(({ tools }) => tools === name);
  }

  /** An own page of the tenant of the moment, if it is shown. */
  page(slug: string): { title: string; text: string } | null {
    const page = (this.valueOrDefault('pages.own') as Item[]).find((item) => item.slug === slug && isOn(item));
    return page ? { title: page.title as string, text: page.text as string } : null;
  }

  /** Whether a link of a menu leads somewhere. */
  private hasPage(link: string): boolean {
    if (/^\/astrology([/?#]|$)/.test(link)) return this.hasTools('astrology');
    const own = /^\/pages\/([^/?#]+)/.exec(link);
    return !own || this.page(own[1]) !== null;
  }

  /** The own text of a legal page, or null for the standard one, with the version that people accept. */
  legalText(page: LegalPage): { text: string | null; version: string } {
    const key = `legal.${page}`;
    const text = (this.valueOf(key) as string | undefined) ?? null;
    const changed = this.legalChanges.get(`${this.tenantOfTheMoment()} ${key}`);
    return { text, version: text && changed ? changed.toISOString() : LEGAL_VERSION };
  }

  /** Set while customers who have not accepted this version yet are asked to. */
  consentRequest(page: LegalPage): { version: string; createdAt: Date } | null {
    return this.consentRequests.get(`${this.tenantOfTheMoment()} ${page}`) ?? null;
  }

  /** The ways to sign in that the tenant of the moment allows and that work. */
  signIn(): SignIn {
    const isMain = this.tenantOfTheMoment() === MAIN_TENANT_ID;
    const isOnAndSet = (key: string, ...services: string[]) => this.valueOrDefault(`signin.${key}`) === true && services.every((path) => Boolean(this.config.get(path)));
    // In development, codes are written to the log.
    const mayLog = process.env.NODE_ENV === 'development';
    const google = isOnAndSet('google', 'oauth.googleClientId', 'oauth.googleClientSecret');
    const emailCode = isOnAndSet('email_code', ...(mayLog ? [] : ['email.sendgridApiKey']));
    const phone = isOnAndSet('phone', ...(mayLog ? [] : ['sms.twilioAccountSid', 'sms.twilioAuthToken', 'sms.twilioPhoneNumber']));
    const registration = this.valueOrDefault('signin.registration') === true;
    return {
      // When a service that everything else needs is gone, people must not be locked out.
      password: isMain || isOnAndSet('password') || !(google || emailCode || phone),
      google,
      emailCode,
      phone,
      phonePrefixes: String(this.valueOrDefault('signin.phone_prefixes') ?? '').split(',').map((prefix) => prefix.trim()).filter(Boolean),
      registration,
      byInvitation: isMain && !registration,
    };
  }

  /** Refuses to leave a tenant without any way to sign in. */
  checkSignIn(tenantId: string, changes: SettingChange[]): void {
    const changed = new Map(changes.map(({ setting, value }) => [setting.key, value]));
    if (![...changed.keys()].some((key) => key.startsWith('signin.'))) return;
    if (tenantId === MAIN_TENANT_ID && changed.get('signin.password') === false) {
      throw new BadRequestException('The password stays on at the main platform: whoever manages tenants signs in there');
    }
    const isOnAfter = (key: string) => {
      const inherited = (tenantId === MAIN_TENANT_ID ? undefined : this.platform.values.get(key)) ?? SETTINGS.get(key)!.default;
      const saved = tenantId === MAIN_TENANT_ID ? this.platform.values.get(key) : this.savedOf(tenantId).values.get(key);
      return (changed.has(key) ? (changed.get(key) ?? inherited) : (saved ?? inherited)) === true;
    };
    if (!['signin.password', 'signin.google', 'signin.email_code', 'signin.phone'].some(isOnAfter)) {
      throw new BadRequestException('At least one way to sign in has to stay on');
    }
  }

  /** For the settings page. A secret is only ever described, never included. */
  describe() {
    return ADMIN_GROUPS.map((group) => ({
      ...group,
      settings: group.settings.map((setting) => this.describeSetting(setting, this.platform, this.presetOf(setting))),
    }));
  }

  /** The same for the services of one tenant. */
  describeTenant(tenantId: string) {
    return TENANT_GROUPS.map((group) => {
      const saved = this.savedOf(tenantId);
      return {
        ...group,
        usesPlatform: this.usesPlatform(tenantId, group),
        settings: group.settings.map((setting) => this.describeSetting(setting, saved, setting.isPreset ? this.platformValue(setting) : undefined)),
      };
    });
  }

  /** The brand, legal texts and rules of one tenant. */
  describeAreas(tenantId: string, groups: SettingGroup[]) {
    const isMain = tenantId === MAIN_TENANT_ID;
    const saved = isMain ? this.platform : this.savedOf(tenantId);
    const fields = (saved.values.get('fields.list') ?? this.platformValue(SETTINGS.get('fields.list')!)) as Field[];
    const withFields = (setting: SettingDefinition): SettingDefinition =>
      setting.columns?.some(({ type }) => type === 'field')
        ? { ...setting, columns: setting.columns.map((column) => (column.type === 'field' ? { ...column, options: fields.map(({ id }) => id), optionNames: fields.map(({ name }) => name) } : column)) }
        : setting;
    return groups.map((group) => ({
      ...group,
      settings: group.settings.map((setting) =>
        this.describeSetting(withFields(setting), saved, !isMain && INHERITED.has(group.area!) ? this.platformValue(setting) : this.presetOf(setting)),
      ),
    }));
  }

  private describeSetting({ config: _config, default: _default, ...setting }: SettingDefinition, saved: Saved, preset: unknown) {
    const value = saved.values.get(setting.key);
    const isUnreadable = saved.unreadable.has(setting.key);
    return {
      ...setting,
      value: setting.type === 'secret' ? null : (value ?? preset ?? null),
      isSet: value !== undefined || (preset !== undefined && preset !== ''),
      /** Saved on the page, so that it can be removed there. */
      isSaved: value !== undefined || isUnreadable,
      isUnreadable,
    };
  }

  /** null removes what was saved, and the original value counts again. */
  async update(changes: Record<string, unknown>, adminId: string): Promise<void> {
    await this.prisma.platform.$transaction(
      this.check(changes).flatMap(({ setting, value }): Prisma.PrismaPromise<unknown>[] => {
        const { key, label } = setting;
        const stored = this.toStored(setting, value) as Prisma.InputJsonValue;
        return [
          value === null
            ? this.prisma.platform.platformSetting.deleteMany({ where: { key } })
            : this.prisma.platform.platformSetting.upsert({
                where: { key },
                update: { value: stored, description: label },
                create: { key, value: stored, description: label },
              }),
          this.prisma.platform.auditLog.create({
            data: {
              tenantId: MAIN_TENANT_ID,
              userId: adminId,
              action: 'SETTING_CHANGE',
              entityType: 'PlatformSetting',
              entityId: key,
              metadata: { value: this.toLog(setting, value) as Prisma.InputJsonValue },
            },
          }),
        ];
      }),
    );
    await this.changed();
  }

  /** What is saved for these settings now, as a log may show it. */
  async savedForLog(db: Prisma.TransactionClient, tenantId: string, changes: SettingChange[]): Promise<Map<string, unknown>> {
    const key = { in: changes.map(({ setting }) => setting.key) };
    const rows: Array<{ key: string; value: unknown }> =
      tenantId === MAIN_TENANT_ID ? await db.platformSetting.findMany({ where: { key } }) : await db.tenantSetting.findMany({ where: { tenantId, key } });
    return new Map(rows.map((row): [string, unknown] => [row.key, this.toLog(SETTINGS.get(row.key)!, row.value)]));
  }

  /** Writes settings of a tenant. The caller has checked who may do that, and calls changed() afterwards. */
  async saveTenant(db: Prisma.TransactionClient, tenantId: string, changes: SettingChange[]): Promise<void> {
    for (const { setting, value } of changes) {
      const { key, label } = setting;
      if (key === 'fields.list') await this.rememberFields(db, tenantId);
      if (groupOf(setting).area === 'legal') await db.tenantLegalText.create({ data: { tenantId, key, text: value as string | null } });
      if (tenantId === MAIN_TENANT_ID) {
        const stored = value as Prisma.InputJsonValue;
        if (value === null) await db.platformSetting.deleteMany({ where: { key } });
        else await db.platformSetting.upsert({ where: { key }, update: { value: stored }, create: { key, value: stored, description: label } });
      } else if (value === null) {
        await db.tenantSetting.deleteMany({ where: { tenantId, key } });
      } else {
        const stored = this.toStored(setting, value) as Prisma.InputJsonValue;
        await db.tenantSetting.upsert({ where: { tenantId_key: { tenantId, key } }, update: { value: stored }, create: { tenantId, key, value: stored } });
      }
    }
  }

  /** Refuses settings that do not exist here and values that cannot be right. */
  check(changes: Record<string, unknown>, groups: SettingGroup[] = ADMIN_GROUPS): SettingChange[] {
    return Object.entries(changes).map(([key, value]) => {
      const setting = groups.flatMap(({ settings }) => settings).find((item) => item.key === key);
      if (!setting) throw new BadRequestException(`There is no setting ${key}`);
      const problem = value === null ? null : settingProblem(setting, value);
      if (problem) throw new BadRequestException(problem);
      return { setting, value: typeof value === 'string' ? value.trim() : value };
    });
  }

  /** What a log may say about a value. */
  toLog({ type, columns }: SettingDefinition, value: unknown): unknown {
    if (value === null) return value;
    if (type === 'secret') return '(secret)';
    if (type === 'list') return listSummary(value, columns);
    return type === 'long' ? `(${(value as string).length} characters)` : value;
  }

  /** After settings, the tree of tenants or its permissions changed: every process loads them again. */
  async changed(): Promise<void> {
    await this.load();
    await this.redis
      .publish(CHANGED_CHANNEL, '')
      .catch((error: Error) => this.logger.warn(`Other processes see the change within a minute: ${error.message}`));
  }

  private toStored({ type }: SettingDefinition, value: unknown): unknown {
    return type === 'secret' && value !== null ? this.crypto.encrypt(value as string) : value;
  }

  private async load(): Promise<void> {
    try {
      const { platformSetting, tenantSetting, tenant, tenantLegalText, tenantConsentRequest } = this.prisma.platform;
      const [rows, tenantRows, tenants, legalTexts, requests] = await Promise.all([
        platformSetting.findMany({ select: { key: true, value: true } }),
        tenantSetting.findMany({ select: { tenantId: true, key: true, value: true } }),
        tenant.findMany({ include: { permissions: true } }),
        tenantLegalText.groupBy({ by: ['tenantId', 'key'], _max: { createdAt: true } }),
        tenantConsentRequest.findMany({ distinct: ['tenantId', 'page'], orderBy: { createdAt: 'desc' } }),
      ]);
      this.platform = this.read(rows, this.platform);
      this.pastFields = new Map(
        [...rows.map((row) => ({ ...row, tenantId: MAIN_TENANT_ID })), ...tenantRows]
          .filter(({ key }) => key === PAST_FIELDS)
          .map(({ tenantId, value }) => [tenantId, value as Record<string, string>]),
      );

      this.identities = new Map(tenants.map(({ id, name, company, countries }) => [id, { name, company: company as Company, countries }]));
      this.legalChanges = new Map(legalTexts.map(({ tenantId, key, _max }) => [`${tenantId} ${key}`, _max.createdAt!]));

      this.consentRequests = new Map(
        requests.flatMap(({ tenantId, page, version, createdAt }) => (version === null ? [] : [[`${tenantId} ${page}`, { version, createdAt }] as const])),
      );

      const byId = new Map(tenants.map((item) => [item.id, item]));
      const rowsOf = new Map<string, typeof tenantRows>();
      for (const row of tenantRows) rowsOf.set(row.tenantId, [...(rowsOf.get(row.tenantId) ?? []), row]);
      this.tenants = new Map(
        tenants.map(({ id, path }) => {
          const chain = idsInPath(path).map((above) => byId.get(above)!);
          const mayShare = TENANT_GROUPS.filter(
            (group) => group.forTenants === 'shared' && permissionOf(chain, platformServiceArea(group.id)).level === 'CHANGE',
          );
          const allowed = (area: 'currencies' | 'countries' | 'languages') => permissionOf(chain, area).limits.allowed as string[] | undefined;
          return [
            id,
            {
              ...this.read(rowsOf.get(id) ?? [], this.tenants.get(id)),
              mayShare: new Set(mayShare.map((group) => group.id)),
              allowedCurrencies: allowed('currencies'),
              allowedCountries: allowed('countries'),
              allowedLanguages: allowed('languages'),
            },
          ];
        }),
      );
    } catch (error) {
      this.logger.warn(`Settings could not be loaded, the last known ones stay: ${(error as Error).message}`);
      return;
    }

    const isLookedUp = new Set(TENANT_GROUPS.flatMap(({ settings }) => settings));
    for (const setting of SETTINGS.values()) {
      if (setting.config && !isLookedUp.has(setting)) this.configure(setting.config, this.platformValue(setting));
    }
  }

  private read(rows: Array<{ key: string; value: unknown }>, before?: Saved): Saved {
    const values = new Map<string, unknown>();
    const unreadable = new Set<string>();
    for (const { key, value } of rows) {
      const setting = SETTINGS.get(key);
      try {
        const readable = setting?.type === 'secret' ? this.crypto.decrypt(value as EncryptedData) : value;
        // Older versions stored values without checking them.
        if (setting && settingProblem(setting, readable) === null) values.set(key, readable);
      } catch {
        unreadable.add(key);
        if (!before?.unreadable.has(key)) this.logger.error(`${key} cannot be read: was CRYPTO_MASTER_KEY changed?`);
      }
    }
    return { values, unreadable };
  }

  private presetOf({ config, default: preset }: SettingDefinition): unknown {
    return config ? this.fromEnvironment.get(config) : preset;
  }

  private platformValue(setting: SettingDefinition): unknown {
    return this.platform.values.get(setting.key) ?? this.presetOf(setting);
  }

  /** A tenant that is not known yet has nothing, and may use nothing. */
  private savedOf(tenantId: string): TenantSaved {
    return this.tenants.get(tenantId) ?? { values: new Map(), unreadable: new Set(), mayShare: new Set() };
  }

  /** All or nothing: the platform's keys are never mixed with an account of the tenant. */
  private usesPlatform(tenantId: string, group: SettingGroup): boolean {
    const { values, unreadable, mayShare } = this.savedOf(tenantId);
    const hasOwnKey = group.settings.some(({ key, type }) => type === 'secret' && (values.has(key) || unreadable.has(key)));
    return mayShare.has(group.id) && !hasOwnKey;
  }

  private tenantValue(tenantId: string, group: SettingGroup, setting: SettingDefinition): unknown {
    const own = this.savedOf(tenantId).values.get(setting.key);
    if (setting.isOwnAlways) return own;
    if (this.usesPlatform(tenantId, group)) return this.platformValue(setting);
    return own ?? (setting.isPreset ? this.platformValue(setting) : undefined);
  }

  /** Makes ConfigService answer for the tenant of the moment. */
  private lookUp(group: SettingGroup, setting: SettingDefinition) {
    const [section, name] = setting.config!.split('.');
    const settings = this.config.get<Record<string, unknown>>(section);
    if (!settings) return;
    Object.defineProperty(settings, name, {
      configurable: true,
      enumerable: true,
      get: () => {
        const tenantId = this.tenantOfTheMoment();
        return tenantId === MAIN_TENANT_ID ? this.platformValue(setting) : this.tenantValue(tenantId, group, setting);
      },
    });
  }

  /** ConfigService.set() would copy secrets into process.env, as text. */
  private configure(path: string, value: unknown) {
    const [section, name] = path.split('.');
    const settings = this.config.get<Record<string, unknown>>(section);
    if (settings) settings[name] = value;
  }
}
