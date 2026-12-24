import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { siteUrl } from '../../database/site-url';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { Channel, CHANNELS, channelSetting, COMMON_VALUES, LAYOUT_ID, MESSAGES, MessageId, messageKey, messageOf, Part, sourceParts } from './catalog';
import { HINDI } from './hindi';
import { emailHtml, fill, formatValue, Reader, Values } from './render';

/** The texts in the code are in English. */
const SOURCE = 'en';
const SHIPPED: Record<string, Record<string, Record<string, string>>> = { hi: HINDI };
const DEFAULT_COLOR = '#4f46e5';

export interface WrittenMessage {
  subject: string;
  text: string;
  sms: string;
  html: string;
}

/** Puts a message into the words and the language of the site of the moment. */
@Injectable()
export class MessageWriter {
  constructor(
    private readonly settings: PlatformSettingsService,
    private readonly config: ConfigService,
  ) {}

  /** Where this message goes at this site. */
  async channelsOf(id: MessageId): Promise<Channel[]> {
    const { channels, isRequired } = messageOf(id);
    const isOn = await Promise.all(
      CHANNELS.map((channel) => (isRequired ? Boolean(channels[channel]) : channel in channels && this.settings.getBoolean(channelSetting(id, channel), channels[channel]!))),
    );
    return CHANNELS.filter((_, index) => isOn[index]);
  }

  /** `drafts` are texts that are not saved yet, for a preview. */
  async write(id: MessageId, values: Values, reader: Reader, drafts: Record<string, string> = {}): Promise<WrittenMessage> {
    const { language } = reader;
    const site = this.config.get<string>('app.name') ?? '';
    const filled: Record<string, string> = {
      ...Object.fromEntries(Object.entries(values).map(([name, value]) => [name, formatValue(value, reader)])),
      firstName: reader.firstName,
      site,
      year: String(new Date().getFullYear()),
    };
    const wording = await this.wordingFor(language, drafts);
    // Without a first name, "Hello ," becomes "Hello,".
    const say = (from: string, part: Part) => fill(wording(from, part), filled).replace(/[ \t]+(?=[,!])/g, '').trim();

    const { button } = MESSAGES[id] as ReturnType<typeof messageOf>;
    // Only pages of this site, or a link that the server made itself.
    const opens = button && fill(button.opens, filled);
    const url = opens && (opens.startsWith('/') ? siteUrl(this.config) + opens : opens);
    const subject = say(id, 'subject').replace(/\s+/g, ' ');
    const text = say(id, 'text');
    const html = emailHtml({
      language,
      site,
      color: this.config.get<string>('app.brandColor') ?? DEFAULT_COLOR,
      subject,
      greeting: say(LAYOUT_ID, 'greeting'),
      text,
      ...(url && { button: { label: say(id, 'button'), url } }),
      copy: say(LAYOUT_ID, 'copy'),
      footer: say(LAYOUT_ID, 'footer'),
    });
    return { subject, text, sms: say(id, 'sms'), html };
  }

  /** The email for programs that show no HTML. */
  static plain({ html }: WrittenMessage): string {
    const body = html.slice(html.indexOf('<body'));
    return body
      .replace(/<a href="[^"]*" style="display[^>]*>[^<]*<\/a>/, '')
      .replace(/<br>/g, '\n')
      .replace(/<\/(p|h1|div)>/g, '\n\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
      .replace(/^[ \t]+/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** What counts for each text: the tenant's words, the platform's, those of the code; and then the same in English. */
  private async wordingFor(language: string, drafts: Record<string, string>) {
    const [here, english] = await Promise.all([this.settings.messageTexts(language), language === SOURCE ? {} : this.settings.messageTexts(SOURCE)]);
    const own: Record<string, string> = { ...here, ...drafts };
    const wording = (id: string, part: Part): string => {
      const key = messageKey(id, part);
      const isChanged = (texts: Record<string, string>) => texts[key] !== undefined;
      if (isChanged(own)) return own[key];
      // Without words of its own, an SMS says what the message says.
      if (part === 'sms') return isChanged(english) && !SHIPPED[language] ? english[key] : `{site}: ${wording(id, 'text').replace(/\s+/g, ' ')}`;
      return SHIPPED[language]?.[id]?.[part] ?? (english as Record<string, string>)[key] ?? sourceParts(id)?.[part] ?? '';
    };
    return wording;
  }

  /** For the page on which the texts are changed. */
  describe(language: string) {
    const of = (id: string) =>
      Object.entries(sourceParts(id)!).map(([part, source]) => ({
        part,
        key: messageKey(id, part as Part),
        source,
        shipped: language === SOURCE ? source : (SHIPPED[language]?.[id]?.[part] ?? null),
      }));
    return {
      common: Object.keys(COMMON_VALUES),
      layout: of(LAYOUT_ID),
      messages: (Object.keys(MESSAGES) as MessageId[]).map((id) => {
        const { label, to, values = {}, channels, isRequired = false } = messageOf(id);
        return { id, label, to, isRequired, values: Object.keys(values), channels: CHANNELS.filter((channel) => channel in channels), parts: of(id) };
      }),
    };
  }
}
