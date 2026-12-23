import { Controller, Get, Post, Body, Req, Res, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { Throttle } from '@nestjs/throttler';
import { clearSessionCookies } from '../auth/session-cookies';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { ComplianceService } from './compliance.service';

@ApiTags('compliance')
@Controller('compliance')
@ApiBearerAuth()
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  @Get('data-export')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Everything stored about me (GDPR Articles 15 and 20)' })
  exportData(@Req() req: { user: AuthenticatedUser }) {
    return this.complianceService.exportUserData(req.user.id);
  }

  @Post('delete-account')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Close my account and erase my personal data (GDPR Article 17)' })
  async deleteAccount(
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.complianceService.deleteOwnAccount(req.user.id, dto);
    clearSessionCookies(res);
    return { deleted: true };
  }
}
