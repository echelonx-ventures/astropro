import { TenantArea } from '../tenants/acting-tenant.guard';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { AdminService } from './admin.service';
import {
  ApproveKycDto,
  InitiatePayoutDto,
  ListAdminPaymentsQueryDto,
  ListAuditLogsQueryDto,
  ListKycQueryDto,
  ListPayoutsQueryDto,
  ListUsersQueryDto,
  MonthlyQueryDto,
  ReasonDto,
  RejectKycDto,
  ReportQueryDto,
  TopConsultantsQueryDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

/**
 * Daily work is open to admins. Whatever sends money out, changes how the
 * platform works or closes an account is for super admins only.
 */
@ApiTags('admin')
@Controller('admin')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth()
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly settings: PlatformSettingsService,
  ) {}

  // ============================================
  // Overview and audit trail
  // ============================================

  @Get('overview')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Platform counters, and revenue per currency' })
  overview() {
    return this.adminService.getOverview();
  }

  @Get('appointments/trend')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Appointments booked in the last N days, by status' })
  trend(@Query() query: ReportQueryDto) {
    return this.adminService.getAppointmentTrend(query);
  }

  @Get('audit-logs')
  @TenantArea('activity', 'VIEW')
  @ApiOperation({ summary: 'Audit trail, newest first' })
  auditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.adminService.listAuditLogs(query);
  }

  // ============================================
  // Users
  // ============================================

  @Get('users')
  @TenantArea('customers', 'VIEW')
  @ApiOperation({ summary: 'List users' })
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.adminService.listUsers(query);
  }

  @Get('users/:id')
  @TenantArea('customers', 'VIEW')
  @ApiOperation({ summary: 'Get one user' })
  getUserById(@Param('id') id: string) {
    return this.adminService.getUserById(id);
  }

  @Patch('users/:id/status')
  @TenantArea('customers', 'CHANGE')
  @ApiOperation({ summary: 'Suspend or reactivate a user' })
  updateUserStatus(@Param('id') id: string, @Body() dto: UpdateUserStatusDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.updateUserStatus(id, dto.status, admin, dto.reason);
  }

  @Post('users/:id/impersonate')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a 15-minute token to act as a user' })
  impersonateUser(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.impersonateUser(id, admin.id);
  }

  @Delete('users/:id')
  @TenantArea('customers', 'CHANGE')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Close an account' })
  deleteUser(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.deleteUser(id, admin);
  }

  // ============================================
  // Payments
  // ============================================

  @Get('payments')
  @TenantArea('payments', 'VIEW')
  @ApiOperation({ summary: 'List payments' })
  listPayments(@Query() query: ListAdminPaymentsQueryDto) {
    return this.adminService.listPayments(query);
  }

  @Get('payments/stats/gateway')
  @TenantArea('payments', 'VIEW')
  @ApiOperation({ summary: 'Payments per gateway, status and currency' })
  paymentGatewayStats() {
    return this.adminService.getPaymentGatewayStats();
  }

  @Get('payments/:id')
  @TenantArea('payments', 'VIEW')
  @ApiOperation({ summary: 'Get one payment' })
  getPaymentById(@Param('id') id: string) {
    return this.adminService.getPaymentById(id);
  }

  @Post('payments/:id/refund')
  @TenantArea('payments', 'CHANGE')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refund a payment through its gateway' })
  refundPayment(@Param('id') id: string, @Body() dto: ReasonDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.refundPayment(id, dto.reason, admin.id);
  }

  // ============================================
  // Revenue reports, one currency at a time
  // ============================================

  @Get('revenue/breakdown')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Appointments per domain, payment status and currency' })
  revenueBreakdown() {
    return this.adminService.getRevenueBreakdown();
  }

  @Get('revenue/trend')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Daily revenue' })
  revenueTrend(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueTrend(query);
  }

  @Get('revenue/by-domain')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Revenue per domain' })
  revenueByDomain(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueByDomain(query);
  }

  @Get('revenue/by-type')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Revenue per payment type' })
  revenueByType(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueByType(query);
  }

  @Get('revenue/top-consultants')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Consultants with the most revenue' })
  topConsultants(@Query() query: TopConsultantsQueryDto) {
    return this.adminService.getTopConsultantsByRevenue(query);
  }

  @Get('revenue/comparison')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'This period against the one before' })
  revenueComparison(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueComparison(query);
  }

  @Get('revenue/metrics')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Average, median and range of payments' })
  revenueMetrics(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueMetrics(query);
  }

  @Get('revenue/monthly-trend')
  @TenantArea('reports', 'VIEW')
  @ApiOperation({ summary: 'Monthly revenue' })
  monthlyRevenue(@Query() query: MonthlyQueryDto) {
    return this.adminService.getMonthlyRevenueTrend(query);
  }

  // ============================================
  // Payouts to consultants
  // ============================================

  @Get('payouts')
  @TenantArea('payouts', 'VIEW')
  @ApiOperation({ summary: 'List payouts; account numbers are masked' })
  listPayouts(@Query() query: ListPayoutsQueryDto) {
    return this.adminService.listPayouts(query);
  }

  @Get('payouts/stats/summary')
  @TenantArea('payouts', 'VIEW')
  @ApiOperation({ summary: 'Payouts per status and currency' })
  payoutStats() {
    return this.adminService.getPayoutStats();
  }

  @Get('payouts/:id')
  @TenantArea('payouts', 'VIEW')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'One payout with the full bank details' })
  getPayoutById(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.getPayoutById(id, admin.id);
  }

  @Post('payouts/initiate')
  @TenantArea('payouts', 'CHANGE')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Enter a payout for a consultant' })
  initiatePayout(@Body() dto: InitiatePayoutDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.initiatePayout(dto, admin.id);
  }

  @Post('payouts/:id/process')
  @TenantArea('payouts', 'CHANGE')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a requested payout' })
  processPayout(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.processPayout(id, admin.id);
  }

  @Post('payouts/:id/complete')
  @TenantArea('payouts', 'CHANGE')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record that the money was transferred' })
  completePayout(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.completePayout(id, admin.id);
  }

  @Post('payouts/:id/cancel')
  @TenantArea('payouts', 'CHANGE')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a payout' })
  cancelPayout(@Param('id') id: string, @Body() dto: ReasonDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.cancelPayout(id, dto.reason, admin.id);
  }

  @Get('consultants/:id/available-earnings')
  @TenantArea('payouts', 'VIEW')
  @ApiOperation({ summary: 'What a consultant earned and can be paid, per currency' })
  consultantBalances(@Param('id') id: string) {
    return this.adminService.getConsultantBalances(id);
  }

  // ============================================
  // Identity documents
  // ============================================

  @Get('kyc')
  @TenantArea('consultants', 'VIEW')
  @ApiOperation({ summary: 'List submitted documents' })
  listKycRecords(@Query() query: ListKycQueryDto) {
    return this.adminService.listKycRecords(query);
  }

  @Get('kyc/stats')
  @TenantArea('consultants', 'VIEW')
  @ApiOperation({ summary: 'Documents per status and type' })
  kycStats() {
    return this.adminService.getKycStats();
  }

  @Get('kyc/:id/file')
  @TenantArea('consultants', 'VIEW')
  @ApiOperation({ summary: 'The document itself, decrypted' })
  async getKycFile(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    const { document, buffer } = await this.adminService.readKycFile(id, admin.id);
    return new StreamableFile(buffer, { type: document.mimeType, disposition: 'inline' });
  }

  @Get('kyc/:id')
  @TenantArea('consultants', 'VIEW')
  @ApiOperation({ summary: 'One submitted document' })
  getKycRecordById(@Param('id') id: string) {
    return this.adminService.getKycRecordById(id);
  }

  @Post('kyc/:id/approve')
  @TenantArea('consultants', 'CHANGE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a document' })
  approveKycRecord(@Param('id') id: string, @Body() dto: ApproveKycDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.approveKycRecord(id, admin.id, dto.reviewNotes);
  }

  @Post('kyc/:id/reject')
  @TenantArea('consultants', 'CHANGE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Turn a document down' })
  rejectKycRecord(@Param('id') id: string, @Body() dto: RejectKycDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.rejectKycRecord(id, admin.id, dto.reviewNotes);
  }
}
