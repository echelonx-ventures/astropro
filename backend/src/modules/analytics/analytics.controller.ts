import { TenantArea } from '../tenants/acting-tenant.guard';
import {
  Controller,
  Post,
  Body,
  Get,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AnalyticsService } from './analytics.service';
import { TrackEventDto, TrackEventsDto } from './dto/track-event.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private analyticsService: AnalyticsService) {}

  // ============================================
  // Public Event Ingestion (no auth required for client-side tracking)
  // ============================================

  @Public()
  @Post('events')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Track a single analytics event (client-side)' })
  async trackEvent(@Body() event: TrackEventDto): Promise<void> {
    await this.analyticsService.trackEvent(event);
  }

  @Public()
  @Post('events/batch')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Track multiple analytics events in batch (client-side)' })
  async trackEvents(@Body() batch: TrackEventsDto): Promise<void> {
    await this.analyticsService.trackEvents(batch);
  }

  // ============================================
  // Admin Analytics Dashboard
  // ============================================

  @Roles('SUPER_ADMIN', 'ADMIN')
  @TenantArea('reports', 'VIEW')
  @UseGuards(RolesGuard)
  @Get('dashboard/event-counts')
  @ApiOperation({ summary: 'Get event counts for dashboard (last 30 days)' })
  async getEventCounts(
    @Query('userId') userId?: string,
    @Query('days') days?: string,
  ): Promise<Record<string, number>> {
    return this.analyticsService.getEventCounts(userId, days ? parseInt(days) : 30);
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @TenantArea('reports', 'VIEW')
  @UseGuards(RolesGuard)
  @Get('dashboard/funnel')
  @ApiOperation({ summary: 'Get funnel analytics for a specific flow' })
  async getFunnelAnalytics(
    @Query('steps') steps = '',
    @Query('userId') userId?: string,
    @Query('days') days?: string,
  ): Promise<Array<{ step: string; count: number; conversionRate: number }>> {
    const stepsArray = steps.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20);
    return this.analyticsService.getFunnelAnalytics(
      stepsArray,
      userId,
      days ? parseInt(days) : 30,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @TenantArea('reports', 'VIEW')
  @UseGuards(RolesGuard)
  @Get('dashboard/top-pages')
  @ApiOperation({ summary: 'Get top pages/screens by views' })
  async getTopPages(
    @Query('days') days?: string,
    @Query('limit') limit?: string,
  ): Promise<Array<{ page: string; views: number }>> {
    return this.analyticsService.getTopPages(
      days ? parseInt(days) : 30,
      limit ? parseInt(limit) : 20,
    );
  }

  @Roles('SUPER_ADMIN', 'ADMIN')
  @TenantArea('reports', 'VIEW')
  @UseGuards(RolesGuard)
  @Get('dashboard/active-users')
  @ApiOperation({ summary: 'Get active users count (daily/weekly/monthly)' })
  async getActiveUsers(
    @Query('period') period?: 'daily' | 'weekly' | 'monthly',
  ): Promise<number> {
    return this.analyticsService.getActiveUsers(period || 'daily');
  }

  // ============================================
  // User Analytics (own data)
  // ============================================

  @Get('my/journey')
  @ApiOperation({ summary: 'Get current user journey events' })
  async getMyJourney(
    @CurrentUser() user: any,
    @Query('limit') limit?: string,
  ): Promise<any[]> {
    return this.analyticsService.getUserJourney(user.id, limit ? parseInt(limit) : 100);
  }
}