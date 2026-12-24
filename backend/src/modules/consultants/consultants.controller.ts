import { NeedsConsent } from '../../common/guards/consent.guard';
import { TenantArea } from '../tenants/acting-tenant.guard';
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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { QueryConsultantsDto } from './dto/query-consultants.dto';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { ConsultantsService } from './consultants.service';
import { AvailabilityService } from './availability/availability.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { CreateReviewDto } from './dto/create-review.dto';
import {
  CreateConsultantDto,
  IdentityDocumentDto,
  RejectConsultantDto,
  RequestPayoutDto,
  ReviewDecisionDto,
  ReviewResponseDto,
  UpdateAvailabilityDto,
  UpdateConsultantDto,
} from './dto/consultant-profile.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { DateRangeQueryDto, PageQueryDto } from '../../common/dto/page-query.dto';
import { UploadedFileData } from '../documents/documents.service';
import { ConsultantAppointmentsQueryDto, ConsultantReviewsQueryDto } from './dto/consultant-lists.dto';
import { KycService } from './kyc.service';

@ApiTags('Consultants')
@Controller('consultants')
export class ConsultantsController {
  constructor(
    private consultantsService: ConsultantsService,
    private availabilityService: AvailabilityService,
    private kyc: KycService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Get('me/dashboard')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant dashboard overview' })
  async getDashboard(@CurrentUser() user: any) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    const overview = await this.consultantsService.getDashboardOverview(consultant.id);
    return { data: overview };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/application')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get own application and the documents sent with it' })
  async getApplication(@CurrentUser() user: any) {
    const application = await this.consultantsService.getApplication(user.id);
    return { data: application && { ...application, documents: await this.kyc.listForUser(user.id) } };
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/identity-documents')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Send an identity document or licence for verification' })
  async submitDocument(
    @CurrentUser() user: any,
    @UploadedFile() file: UploadedFileData | undefined,
    @Body() dto: IdentityDocumentDto,
  ) {
    await this.consultantsService.findByUserId(user.id);
    return { data: await this.kyc.submit(user.id, file, dto) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/appointments')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant appointments' })
  async getAppointments(@CurrentUser() user: any, @Query() query: ConsultantAppointmentsQueryDto) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.getConsultantAppointments(consultant.id, query) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/earnings')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant earnings' })
  async getEarnings(@CurrentUser() user: any, @Query() query: DateRangeQueryDto) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.getConsultantEarnings(consultant.id, query) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/payouts')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List own payouts' })
  async getPayouts(@CurrentUser() user: any, @Query() query: PageQueryDto) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.getPayouts(consultant.id, query) };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/reviews')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get consultant reviews' })
  async getReviews(@CurrentUser() user: any, @Query() query: ConsultantReviewsQueryDto) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.getConsultantReviews(consultant.id, query) };
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/reviews/:reviewId/respond')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reply to a review' })
  async respondToReview(
    @CurrentUser() user: any,
    @Param('reviewId') reviewId: string,
    @Body() dto: ReviewResponseDto,
  ) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.respondToReview(consultant.id, reviewId, dto.comment.trim()) };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reviews')
  @NeedsConsent()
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
    @Body() body: RequestPayoutDto,
  ) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    const payout = await this.consultantsService.requestPayout(consultant.id, body);
    return { data: payout };
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'List all verified consultants' })
  async findAll(@Query() query: QueryConsultantsDto) {
    const result = await this.consultantsService.findAll({
      page: query.page ?? 1,
      limit: query.limit ?? 20,
      domain: query.domain,
      minRating: query.minRating,
      maxPrice: query.maxPrice,
      currency: query.currency,
      specialty: query.specialty,
      available: query.available,
      search: query.search,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    });
    return { data: result };
  }

  // Declared before ':id', which would otherwise capture it.
  @Roles('ADMIN')
  @TenantArea('consultants', 'VIEW')
  @UseGuards(RolesGuard)
  @Get('pending')
  @ApiOperation({ summary: 'List consultants pending verification' })
  async getPending(@Query() query: PageQueryDto) {
    return { data: await this.consultantsService.getPendingVerification(query) };
  }

  // Declared before ':id/availability', which would otherwise capture it.
  @UseGuards(JwtAuthGuard)
  @Get('me/availability')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get own weekly hours and exceptions' })
  async getOwnAvailability(@CurrentUser() user: any) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.getAvailabilitySettings(consultant.id) };
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get consultant details' })
  async findById(@Param('id') id: string) {
    const consultant = await this.consultantsService.findPublicById(id);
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
    );
    return { data: { consultantId: id, timezone: userTimezone, slots } };
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  @NeedsConsent()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register as a consultant' })
  async create(
    @CurrentUser() user: any,
    @Body() dto: CreateConsultantDto,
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
    @Body() dto: UpdateConsultantDto,
  ) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    const updated = await this.consultantsService.update(consultant.id, dto);
    return { data: updated };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/availability')
  @ApiOperation({ summary: 'Update own availability' })
  async updateAvailability(
    @CurrentUser() user: any,
    @Body() body: UpdateAvailabilityDto,
  ) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    const result = await this.consultantsService.updateAvailability(
      consultant.id,
      body.availability,
      body.exceptions,
      body.timezone,
    );
    return { data: result };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/calendar/export')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Export consultant calendar (.ics text and file name)' })
  async exportCalendar(@CurrentUser() user: any, @Query() query: ConsultantAppointmentsQueryDto) {
    const consultant = await this.consultantsService.findByUserId(user.id);
    return { data: await this.consultantsService.exportCalendar(consultant.id, query) };
  }

  // Admin endpoints
  @Roles('ADMIN')
  @TenantArea('consultants', 'CHANGE')
  @UseGuards(RolesGuard)
  @Post(':id/verify')
  @ApiOperation({ summary: 'Verify a consultant' })
  async verify(
    @Param('id') id: string,
    @CurrentUser() admin: any,
    @Body() body: ReviewDecisionDto,
  ) {
    const updated = await this.consultantsService.verify(id, admin.id, body.notes);
    return { data: updated };
  }

  @Roles('ADMIN')
  @TenantArea('consultants', 'CHANGE')
  @UseGuards(RolesGuard)
  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject a consultant application' })
  async reject(
    @Param('id') id: string,
    @CurrentUser() admin: any,
    @Body() body: RejectConsultantDto,
  ) {
    const updated = await this.consultantsService.reject(id, admin.id, body.reason.trim());
    return { data: updated };
  }
}
