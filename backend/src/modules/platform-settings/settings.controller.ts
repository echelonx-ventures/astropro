import { Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { IsObject } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { PlatformSettingsService } from './platform-settings.service';
import { ServiceCheck } from './service-check';
import { LEGAL_PAGES, LegalPage } from './settings-catalog';

export class UpdateSettingsDto {
  /** Key and new value; null removes what was saved. */
  @IsObject()
  changes: Record<string, unknown>;
}

@ApiTags('settings')
@Controller()
export class SettingsController {
  constructor(
    private readonly settings: PlatformSettingsService,
    private readonly serviceCheck: ServiceCheck,
    private readonly config: ConfigService,
  ) {}

  // The server of the website asks this for all visitors, from one address.
  @Get('settings')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'What the website needs to know before anyone signs in' })
  async site() {
    return {
      ...this.settings.site(),
      messaging: await this.settings.getBoolean('feature.enable_messaging', true),
      googleSignIn: Boolean(this.config.get('oauth.googleClientId') && this.config.get('oauth.googleClientSecret')),
      aiChat:
        Boolean(this.config.get('ai.openrouterApiKey') || this.config.get('ai.openaiApiKey')) &&
        this.settings.fields().some((field) => field.aiChat !== false) &&
        (await this.settings.getBoolean('feature.enable_ai_chat', true)),
    };
  }

  @Get('settings/legal/:page')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'The own text of a legal page, or null for the standard one' })
  legal(@Param('page') page: string) {
    if (!LEGAL_PAGES.includes(page as LegalPage)) throw new NotFoundException();
    return this.settings.legalText(page as LegalPage);
  }

  @Get('settings/texts/:language')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Texts in the words of this site, over those that come with the website' })
  texts(@Param('language') language: string) {
    if (!this.settings.languages().includes(language)) throw new NotFoundException('This language is not offered here');
    return this.settings.texts(language);
  }

  @Get('settings/pages/:slug')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'A page that this site has written itself' })
  page(@Param('slug') slug: string) {
    const page = this.settings.page(slug);
    if (!page) throw new NotFoundException('There is no such page');
    return page;
  }

  @Get('admin/settings')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'All settings; secrets are never included' })
  list() {
    return this.describe();
  }

  @Patch('admin/settings')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change settings' })
  async update(@Body() { changes }: UpdateSettingsDto, @CurrentUser() admin: AuthenticatedUser) {
    await this.settings.update(changes, admin.id);
    return this.describe();
  }

  private describe() {
    return this.settings.describe().map(({ address, ...group }) => ({
      ...group,
      address: address && { label: address.label, urls: [`${this.config.get('app.appUrl')}/api/v1${address.path}`] },
    }));
  }

  @Post('admin/settings/test/:service')
  @HttpCode(200)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Try out whether a service accepts the saved keys' })
  test(@Param('service') service: string) {
    return this.serviceCheck.run(service);
  }
}
