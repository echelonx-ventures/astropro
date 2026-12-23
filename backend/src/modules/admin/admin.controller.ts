import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseArrayPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TemplateService } from '../notifications/templates/template.service';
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
  SettingDto,
  TopConsultantsQueryDto,
  UpdateSettingDto,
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
    private readonly templateService: TemplateService,
  ) {}

  // ============================================
  // Overview and audit trail
  // ============================================

  @Get('overview')
  @ApiOperation({ summary: 'Platform counters, and revenue per currency' })
  overview() {
    return this.adminService.getOverview();
  }

  @Get('appointments/trend')
  @ApiOperation({ summary: 'Appointments booked in the last N days, by status' })
  trend(@Query() query: ReportQueryDto) {
    return this.adminService.getAppointmentTrend(query);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'Audit trail, newest first' })
  auditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.adminService.listAuditLogs(query);
  }

  // ============================================
  // Users
  // ============================================

  @Get('users')
  @ApiOperation({ summary: 'List users' })
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.adminService.listUsers(query);
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'Get one user' })
  getUserById(@Param('id') id: string) {
    return this.adminService.getUserById(id);
  }

  @Patch('users/:id/status')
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
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Close an account' })
  deleteUser(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.deleteUser(id, admin);
  }

  // ============================================
  // Payments
  // ============================================

  @Get('payments')
  @ApiOperation({ summary: 'List payments' })
  listPayments(@Query() query: ListAdminPaymentsQueryDto) {
    return this.adminService.listPayments(query);
  }

  @Get('payments/stats/gateway')
  @ApiOperation({ summary: 'Payments per gateway, status and currency' })
  paymentGatewayStats() {
    return this.adminService.getPaymentGatewayStats();
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'Get one payment' })
  getPaymentById(@Param('id') id: string) {
    return this.adminService.getPaymentById(id);
  }

  @Post('payments/:id/refund')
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
  @ApiOperation({ summary: 'Appointments per domain, payment status and currency' })
  revenueBreakdown() {
    return this.adminService.getRevenueBreakdown();
  }

  @Get('revenue/trend')
  @ApiOperation({ summary: 'Daily revenue' })
  revenueTrend(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueTrend(query);
  }

  @Get('revenue/by-domain')
  @ApiOperation({ summary: 'Revenue per domain' })
  revenueByDomain(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueByDomain(query);
  }

  @Get('revenue/by-type')
  @ApiOperation({ summary: 'Revenue per payment type' })
  revenueByType(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueByType(query);
  }

  @Get('revenue/top-consultants')
  @ApiOperation({ summary: 'Consultants with the most revenue' })
  topConsultants(@Query() query: TopConsultantsQueryDto) {
    return this.adminService.getTopConsultantsByRevenue(query);
  }

  @Get('revenue/comparison')
  @ApiOperation({ summary: 'This period against the one before' })
  revenueComparison(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueComparison(query);
  }

  @Get('revenue/metrics')
  @ApiOperation({ summary: 'Average, median and range of payments' })
  revenueMetrics(@Query() query: ReportQueryDto) {
    return this.adminService.getRevenueMetrics(query);
  }

  @Get('revenue/monthly-trend')
  @ApiOperation({ summary: 'Monthly revenue' })
  monthlyRevenue(@Query() query: MonthlyQueryDto) {
    return this.adminService.getMonthlyRevenueTrend(query);
  }

  // ============================================
  // Payouts to consultants
  // ============================================

  @Get('payouts')
  @ApiOperation({ summary: 'List payouts; account numbers are masked' })
  listPayouts(@Query() query: ListPayoutsQueryDto) {
    return this.adminService.listPayouts(query);
  }

  @Get('payouts/stats/summary')
  @ApiOperation({ summary: 'Payouts per status and currency' })
  payoutStats() {
    return this.adminService.getPayoutStats();
  }

  @Get('payouts/:id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'One payout with the full bank details' })
  getPayoutById(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.getPayoutById(id, admin.id);
  }

  @Post('payouts/initiate')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Enter a payout for a consultant' })
  initiatePayout(@Body() dto: InitiatePayoutDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.initiatePayout(dto, admin.id);
  }

  @Post('payouts/:id/process')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a requested payout' })
  processPayout(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.processPayout(id, admin.id);
  }

  @Post('payouts/:id/complete')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record that the money was transferred' })
  completePayout(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.completePayout(id, admin.id);
  }

  @Post('payouts/:id/cancel')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a payout' })
  cancelPayout(@Param('id') id: string, @Body() dto: ReasonDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.cancelPayout(id, dto.reason, admin.id);
  }

  @Get('consultants/:id/available-earnings')
  @ApiOperation({ summary: 'What a consultant earned and can be paid, per currency' })
  consultantBalances(@Param('id') id: string) {
    return this.adminService.getConsultantBalances(id);
  }

  // ============================================
  // Platform settings
  // ============================================

  @Get('settings')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'All settings' })
  getAllSettings() {
    return this.adminService.getAllSettings();
  }

  @Get('settings/public')
  @ApiOperation({ summary: 'Settings the website may read' })
  getPublicSettings() {
    return this.adminService.getPublicSettings();
  }

  @Get('settings/:key')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'One setting' })
  getSettingByKey(@Param('key') key: string) {
    return this.adminService.getSettingByKey(key);
  }

  @Post('settings')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or update a setting' })
  upsertSetting(@Body() dto: SettingDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.upsertSetting(dto, admin.id);
  }

  @Patch('settings/:key')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update a setting' })
  updateSetting(@Param('key') key: string, @Body() dto: UpdateSettingDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.updateSetting(key, dto, admin.id);
  }

  @Delete('settings/:key')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Delete a setting' })
  deleteSetting(@Param('key') key: string, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.deleteSetting(key, admin.id);
  }

  @Post('settings/bulk')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or update several settings' })
  @ApiBody({ type: [SettingDto] })
  bulkUpsertSettings(
    @Body(new ParseArrayPipe({ items: SettingDto, whitelist: true, forbidNonWhitelisted: true })) dtos: SettingDto[],
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    return this.adminService.bulkUpsertSettings(dtos, admin.id);
  }

  @Post('settings/initialize')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add the default settings that are missing' })
  initializeDefaultSettings() {
    return this.adminService.initializeDefaultSettings();
  }

  // ============================================
  // Identity documents
  // ============================================

  @Get('kyc')
  @ApiOperation({ summary: 'List submitted documents' })
  listKycRecords(@Query() query: ListKycQueryDto) {
    return this.adminService.listKycRecords(query);
  }

  @Get('kyc/stats')
  @ApiOperation({ summary: 'Documents per status and type' })
  kycStats() {
    return this.adminService.getKycStats();
  }

  @Get('kyc/:id/file')
  @ApiOperation({ summary: 'The document itself, decrypted' })
  async getKycFile(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser) {
    const { document, buffer } = await this.adminService.readKycFile(id, admin.id);
    return new StreamableFile(buffer, { type: document.mimeType, disposition: 'inline' });
  }

  @Get('kyc/:id')
  @ApiOperation({ summary: 'One submitted document' })
  getKycRecordById(@Param('id') id: string) {
    return this.adminService.getKycRecordById(id);
  }

  @Post('kyc/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a document' })
  approveKycRecord(@Param('id') id: string, @Body() dto: ApproveKycDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.approveKycRecord(id, admin.id, dto.reviewNotes);
  }

  @Post('kyc/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Turn a document down' })
  rejectKycRecord(@Param('id') id: string, @Body() dto: RejectKycDto, @CurrentUser() admin: AuthenticatedUser) {
    return this.adminService.rejectKycRecord(id, admin.id, dto.reviewNotes);
  }

  // ============================================
  // Email Template Preview
  // ============================================

  @Get('emails/templates')
  @ApiOperation({ summary: 'List all available email templates' })
  listEmailTemplates() {
    return { templates: this.templateService.getAvailableTemplates() };
  }

  @Get('emails/preview/:templateName')
  @ApiOperation({ summary: 'Preview a specific email template with sample data' })
  @ApiParam({ name: 'templateName', description: 'Template name (e.g., welcome, password-reset, appointment-reminder, booking-confirmation, payment-receipt)' })
  @ApiQuery({ name: 'format', required: false, enum: ['html', 'json'], description: 'Response format: html (default) or json' })
  previewEmailTemplate(
    @Param('templateName') templateName: string,
    @Query('format') format?: 'html' | 'json',
  ) {
    if (!this.templateService.getAvailableTemplates().includes(templateName)) {
      throw new NotFoundException(`There is no email template called "${templateName}"`);
    }
    const sampleData = { ...this.templateService.getDefaultData(), ...this.getSampleDataForTemplate(templateName) };
    const html = this.templateService.render(templateName, sampleData);
    // HTML can be opened in a browser or sent to an email testing service.
    return format === 'json' ? { templateName, html, sampleData } : html;
  }

  @Get('emails/preview')
  @ApiOperation({ summary: 'Preview all email templates with sample data (for Litmus/Email on Acid testing)' })
  @ApiQuery({ name: 'format', required: false, enum: ['html', 'json'], description: 'Response format: html (default - renders all templates in one page) or json' })
  previewAllEmailTemplates(@Query('format') format?: 'html' | 'json') {
    const templates = this.templateService.getAvailableTemplates();
    const defaultData = this.templateService.getDefaultData();
    const results: Array<{ templateName: string; html: string; sampleData: Record<string, unknown>; error?: string }> = [];

    for (const templateName of templates) {
      // Skip SMS templates
      if (templateName.endsWith('-sms')) continue;

      const sampleData = this.getSampleDataForTemplate(templateName);
      try {
        const html = this.templateService.render(templateName, { ...defaultData, ...sampleData });
        results.push({ templateName, html, sampleData: { ...defaultData, ...sampleData } });
      } catch (error) {
        results.push({
          templateName,
          html: '',
          sampleData: { ...defaultData, ...sampleData },
          error: (error as Error).message,
        });
      }
    }

    if (format === 'json') {
      return { templates: results };
    }

    // Return combined HTML page with all templates for easy testing
    const combinedHtml = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Email Template Preview - All Templates</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
    .container { max-width: 800px; margin: 0 auto; }
    .header { text-align: center; margin-bottom: 40px; padding: 20px; background: #fff; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
    .header h1 { margin: 0; color: #333; }
    .header p { color: #666; margin: 10px 0 0; }
    .template-card { background: #fff; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); margin-bottom: 30px; overflow: hidden; }
    .template-header { padding: 16px 20px; background: #f8f9fa; border-bottom: 1px solid #e9ecef; display: flex; justify-content: space-between; align-items: center; }
    .template-header h2 { margin: 0; font-size: 18px; color: #333; }
    .template-badge { font-size: 12px; padding: 4px 8px; background: #e9ecef; border-radius: 4px; color: #495057; font-family: monospace; }
    .template-preview { padding: 0; }
    .template-preview iframe { width: 100%; border: none; display: block; min-height: 400px; }
    .error { padding: 20px; color: #dc3545; background: #fff5f5; }
    .toc { background: #fff; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); padding: 20px; margin-bottom: 30px; position: sticky; top: 20px; }
    .toc h3 { margin: 0 0 16px; }
    .toc ul { list-style: none; padding: 0; margin: 0; }
    .toc li { margin: 8px 0; }
    .toc a { color: #0066cc; text-decoration: none; }
    .toc a:hover { text-decoration: underline; }
    .sms-note { font-size: 14px; color: #6c757d; font-style: italic; }
  </style>
</head>
<body>
  <div class="container">
    <div class="toc">
      <h3>Table of Contents</h3>
      <ul>
        ${results.map((r, i) => `<li><a href="#template-${i}">${r.templateName}</a></li>`).join('')}
      </ul>
      <p class="sms-note">Note: SMS templates are excluded from this preview. Use the individual template endpoint for SMS templates.</p>
    </div>

    <div class="header">
      <h1>Email Template Preview</h1>
      <p>All available email templates rendered with sample data. Use this page for testing in Litmus, Email on Acid, or browser.</p>
      <p><strong>${results.length}</strong> templates • Generated at ${new Date().toISOString()}</p>
    </div>

    ${results.map((r, i) => `
      <div class="template-card" id="template-${i}">
        <div class="template-header">
          <h2>${r.templateName}</h2>
          <span class="template-badge">${r.templateName}.hbs</span>
        </div>
        <div class="template-preview">
          ${r.error ? `<div class="error">Error rendering template: ${r.error}</div>` : r.html}
        </div>
      </div>
    `).join('')}
  </div>
</body>
</html>
    `;

    return combinedHtml;
  }

  private getSampleDataForTemplate(templateName: string): Record<string, unknown> {
    const baseSampleData = {
      firstName: 'John',
      email: 'john.doe@example.com',
      resetUrl: 'https://app.astropro.com/reset-password?token=sample-token-123',
      expiryHours: 24,
      consultantName: 'Dr. Sarah Mitchell',
      consultantSpecialty: 'Vedic Astrology',
      appointmentDate: 'December 15, 2024',
      appointmentTime: '2:00 PM',
      timezone: 'EST',
      duration: 60,
      appointmentType: 'Video Consultation',
      meetingUrl: 'https://meet.astropro.com/room/abc123',
      appointmentId: 'apt_abc123',
      timeUntilAppointment: '24 hours',
      paymentRequired: true,
      amount: '$150.00',
      currency: 'USD',
      transactionId: 'txn_xyz789',
      paymentDate: 'December 10, 2024',
      status: 'Completed',
      paymentMethod: 'Credit Card (Visa **** 4242)',
      paymentId: 'pay_abc123',
    };

    // Template-specific overrides
    switch (templateName) {
      case 'welcome':
        return { ...baseSampleData, firstName: 'John' };
      case 'password-reset':
        return { ...baseSampleData, firstName: 'John', resetUrl: baseSampleData.resetUrl, expiryHours: baseSampleData.expiryHours };
      case 'appointment-reminder':
        return {
          ...baseSampleData,
          firstName: 'John',
          consultantName: baseSampleData.consultantName,
          consultantSpecialty: baseSampleData.consultantSpecialty,
          appointmentDate: baseSampleData.appointmentDate,
          appointmentTime: baseSampleData.appointmentTime,
          timezone: baseSampleData.timezone,
          duration: baseSampleData.duration,
          appointmentType: baseSampleData.appointmentType,
          meetingUrl: baseSampleData.meetingUrl,
          appointmentId: baseSampleData.appointmentId,
          timeUntilAppointment: baseSampleData.timeUntilAppointment,
        };
      case 'booking-confirmation':
        return {
          ...baseSampleData,
          firstName: 'John',
          consultantName: baseSampleData.consultantName,
          consultantSpecialty: baseSampleData.consultantSpecialty,
          appointmentDate: baseSampleData.appointmentDate,
          appointmentTime: baseSampleData.appointmentTime,
          timezone: baseSampleData.timezone,
          duration: baseSampleData.duration,
          appointmentType: baseSampleData.appointmentType,
          meetingUrl: baseSampleData.meetingUrl,
          appointmentId: baseSampleData.appointmentId,
          paymentRequired: baseSampleData.paymentRequired,
          amount: baseSampleData.amount,
          currency: baseSampleData.currency,
        };
      case 'payment-receipt':
        return {
          ...baseSampleData,
          firstName: 'John',
          consultantName: baseSampleData.consultantName,
          appointmentDate: baseSampleData.appointmentDate,
          appointmentTime: baseSampleData.appointmentTime,
          transactionId: baseSampleData.transactionId,
          paymentDate: baseSampleData.paymentDate,
          amount: baseSampleData.amount,
          currency: baseSampleData.currency,
          status: baseSampleData.status,
          paymentMethod: baseSampleData.paymentMethod,
          paymentId: baseSampleData.paymentId,
        };
      default:
        return baseSampleData;
    }
  }
}