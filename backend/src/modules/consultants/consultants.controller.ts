import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ConsultantsService } from './consultants.service';
import { AvailabilityService } from './availability/availability.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { CreateReviewDto } from './dto/create-review.dto';
import { Response } from 'express';

@ApiTags('Consultants')
@Controller('consultants')
export class ConsultantsController {
  constructor(
    private consultantsService: ConsultantsService,
    private availabilityService: AvailabilityService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Get('me/dashboard')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant dashboard overview' })
  async getDashboard(@CurrentUser() user: any) {
    const consultant = await this.consultantsService.findById(user.id);
    const overview = await this.consultantsService.getDashboardOverview(consultant.id);
    return { data: overview };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/appointments')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant appointments' })
  async getAppointments(
    @CurrentUser() user: any,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('status') status?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const result = await this.consultantsService.getConsultantAppointments(consultant.id, {
      page: parseInt(page),
      limit: parseInt(limit),
      status,
      fromDate,
      toDate,
    });
    return { data: result };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/earnings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant earnings' })
  async getEarnings(
    @CurrentUser() user: any,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const result = await this.consultantsService.getConsultantEarnings(consultant.id, {
      page: parseInt(page),
      limit: parseInt(limit),
      fromDate,
      toDate,
    });
    return { data: result };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/reviews')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant reviews' })
  async getReviews(
    @CurrentUser() user: any,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const result = await this.consultantsService.getConsultantReviews(consultant.id, {
      page: parseInt(page),
      limit: parseInt(limit),
    });
    return { data: result };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reviews')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Review a consultant after a completed appointment' })
  async createReview(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() dto: CreateReviewDto,
  ) {
    const review = await this.consultantsService.createReview(id, user.id, dto);
    return { data: review };
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/payout')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Request payout' })
  async requestPayout(
    @CurrentUser() user: any,
    @Body() body: { amount: number; bankDetails: any },
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const payout = await this.consultantsService.requestPayout(consultant.id, body.amount, body.bankDetails);
    return { data: payout };
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'List all verified consultants' })
  async findAll(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('domain') domain?: string,
    @Query('minRating') minRating?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('specialty') specialty?: string,
    @Query('available') available?: string,
    @Query('search') search?: string,
    @Query('sortBy') sortBy = 'ratingAvg',
    @Query('sortOrder') sortOrder: 'asc' | 'desc' = 'desc',
  ) {
    const result = await this.consultantsService.findAll({
      page: parseInt(page),
      limit: parseInt(limit),
      domain,
      minRating: minRating ? parseFloat(minRating) : undefined,
      maxPrice: maxPrice ? parseFloat(maxPrice) : undefined,
      specialty,
      available: available === 'true' ? true : available === 'false' ? false : undefined,
      search,
      sortBy,
      sortOrder,
    });
    return { data: result };
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get consultant details' })
  async findById(@Param('id') id: string) {
    const consultant = await this.consultantsService.findById(id);
    return { data: consultant };
  }

  @Public()
  @Get(':id/availability')
  @ApiOperation({ summary: 'Get consultant availability slots' })
  async getAvailability(
    @Param('id') id: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @Query('userTimezone') userTimezone = 'UTC',
  ) {
    const slots = await this.availabilityService.getAvailableSlots(
      id,
      new Date(startDate),
      new Date(endDate),
      userTimezone,
    );
    return { data: { consultantId: id, timezone: userTimezone, slots } };
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register as a consultant' })
  async create(
    @CurrentUser() user: any,
    @Body() dto: any,
  ) {
    const consultant = await this.consultantsService.create(user.id, dto);
    return {
      data: {
        id: consultant.id,
        verificationStatus: consultant.verificationStatus,
        message: 'Application submitted. Verification takes 2-5 business days.',
      },
    };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me')
  @ApiOperation({ summary: 'Update own consultant profile' })
  async update(
    @CurrentUser() user: any,
    @Body() dto: any,
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const updated = await this.consultantsService.update(consultant.id, dto);
    return { data: updated };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/availability')
  @ApiOperation({ summary: 'Update own availability' })
  async updateAvailability(
    @CurrentUser() user: any,
    @Body() body: { availability: any[]; exceptions: any[] },
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const result = await this.consultantsService.updateAvailability(
      consultant.id,
      body.availability,
      body.exceptions,
    );
    return { data: result };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/calendar/export')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Export consultant calendar as .ics file' })
  @ApiQuery({ name: 'fromDate', required: false, description: 'Filter from date (ISO 8601)' })
  @ApiQuery({ name: 'toDate', required: false, description: 'Filter to date (ISO 8601)' })
  @ApiQuery({ name: 'status', required: false, description: 'Filter by appointment status' })
  async exportCalendar(
    @CurrentUser() user: any,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('status') status?: string,
    @Res() res?: Response,
  ) {
    const consultant = await this.consultantsService.findById(user.id);
    const result = await this.consultantsService.exportCalendar(consultant.id, { fromDate, toDate, status });

    if (res) {
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      return res.send(result.content);
    }

    return { data: result };
  }

  // Admin endpoints
  @Roles('SUPER_ADMIN')
  @UseGuards(RolesGuard)
  @Get('pending')
  @ApiOperation({ summary: 'List consultants pending verification' })
  async getPending(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ) {
    const result = await this.consultantsService.getPendingVerification(
      parseInt(page),
      parseInt(limit),
    );
    return { data: result };
  }

  @Roles('SUPER_ADMIN')
  @UseGuards(RolesGuard)
  @Post(':id/verify')
  @ApiOperation({ summary: 'Verify a consultant' })
  async verify(
    @Param('id') id: string,
    @CurrentUser() admin: any,
    @Body() body: { notes?: string },
  ) {
    const updated = await this.consultantsService.verify(id, admin.id, body.notes);
    return { data: updated };
  }

  @Roles('SUPER_ADMIN')
  @UseGuards(RolesGuard)
  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject a consultant application' })
  async reject(
    @Param('id') id: string,
    @Body() body: { reason: string },
  ) {
    const updated = await this.consultantsService.reject(id, body.reason);
    return { data: updated };
  }
}
