import { ApplyReferralDto } from './dto/apply-referral.dto';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import {
  Controller,
  Delete,
  Get,
  Patch,
  Body,
  UseGuards,
  Post,
  BadRequestException,
  UploadedFile,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  Req,
  Res,
  Param,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { ChangePasswordDto } from '../auth/dto/password.dto';
import { DocumentsService } from '../documents/documents.service';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { AcceptConsentsDto } from './dto/accept-consents.dto';
import { ConsentsService } from '../platform-settings/consents.service';
import { RequestCodeDto, UseCodeDto } from '../auth/dto/sign-in-code.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser, JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Public } from '../../common/decorators/public.decorator';

/** The website sends about 50 KB: it makes the picture smaller first. */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(
    private usersService: UsersService,
    private authService: AuthService,
    private documentsService: DocumentsService,
    private consents: ConsentsService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  async getMe(@CurrentUser() user: any) {
    const fullUser = await this.usersService.findById(user.id);
    const { passwordHash, ...safeUser } = fullUser as any;
    return { data: safeUser };
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update current user profile' })
  async updateMe(
    @CurrentUser() user: any,
    @Body() dto: UpdateUserDto,
  ) {
    const updated = await this.usersService.update(user.id, dto);
    const { passwordHash, ...safeUser } = updated as any;
    return { data: safeUser };
  }

  @Patch('me/preferences')
  @ApiOperation({ summary: 'Update user preferences' })
  async updatePreferences(
    @CurrentUser() ctx: any,
    @Body() preferences: UpdatePreferencesDto,
  ) {
    const updated = await this.usersService.updatePreferences(ctx.id, preferences);
    return { data: updated };
  }

  @Post('me/consents')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept new versions of the terms or the privacy policy' })
  async acceptConsents(@CurrentUser() user: AuthenticatedUser, @Body() dto: AcceptConsentsDto, @Req() req: Request) {
    await this.consents.accept(user.id, dto, req.ip, req.headers['user-agent']);
    return this.getMe(user);
  }

  @Post('me/phone/code')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a code to a mobile number to sign in with from now on' })
  async requestPhoneCode(@CurrentUser() user: AuthenticatedUser, @Body() { to, language }: RequestCodeDto) {
    await this.authService.requestPhoneCode(user.id, to, language);
    return { data: { sent: true } };
  }

  @Post('me/phone')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Use this mobile number to sign in' })
  async addPhone(@CurrentUser() user: AuthenticatedUser, @Body() { to, code }: UseCodeDto) {
    await this.authService.addPhone(user.id, to, code);
    return this.getMe(user);
  }

  @Delete('me/phone')
  @ApiOperation({ summary: 'Stop signing in with the mobile number' })
  async removePhone(@CurrentUser() user: AuthenticatedUser) {
    await this.authService.removePhone(user.id);
    return this.getMe(user);
  }

  @Post('me/change-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change user password' })
  async changePassword(@CurrentUser() ctx: any, @Body() body: ChangePasswordDto, @Req() req: Request) {
    await this.authService.changePassword(
      ctx.id,
      body.currentPassword,
      body.newPassword,
      req.cookies?.refresh_token,
    );
    return { data: { message: 'Password changed successfully' } };
  }

  @Post('me/avatar')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a profile picture (JPEG or PNG, up to 2 MB)' })
  async uploadAvatar(@CurrentUser() user: any, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException('Choose a picture');
    return { data: await this.usersService.setAvatar(user.id, file.buffer) };
  }

  @Delete('me/avatar')
  @ApiOperation({ summary: 'Remove the profile picture' })
  async removeAvatar(@CurrentUser() user: any) {
    return { data: await this.usersService.setAvatar(user.id, null) };
  }

  // Public, as the consultant directory shows pictures to everyone. Not counted
  // by the rate limit: one page of the directory loads many of them.
  @Public()
  @SkipThrottle()
  @Get('avatars/:name')
  @ApiOperation({ summary: 'A profile picture' })
  async getAvatar(@Param('name') name: string, @Res() res: Response) {
    const { mimeType, buffer } = await this.documentsService.readAvatar(name);
    res.set({
      'Content-Type': mimeType,
      'X-Content-Type-Options': 'nosniff',
      // A new picture gets a new address, so this one never changes.
      'Cache-Control': 'public, max-age=86400, immutable',
      // The website can be on another host than the API.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.send(buffer);
  }

  // ============================================
  // Referral Program
  // ============================================

  @Get('me/referral')
  @ApiOperation({ summary: 'Get current user referral code and stats' })
  async getMyReferralCode(@CurrentUser() user: any) {
    const referral = await this.usersService.getReferralCode(user.id);
    return { data: referral };
  }

  @Post('me/referral/apply')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply a referral code during registration' })
  async applyReferralCode(
    @CurrentUser() user: any,
    @Body() body: ApplyReferralDto,
  ) {
    const result = await this.usersService.applyReferralCode(body.code, user.id);
    return { data: result };
  }

  @Get('me/referral/stats')
  @ApiOperation({ summary: 'Get referral statistics for current user' })
  async getMyReferralStats(@CurrentUser() user: any) {
    const stats = await this.usersService.getReferralStats(user.id);
    return { data: stats };
  }
}
