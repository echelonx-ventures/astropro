import { NeedsConsent } from '../../common/guards/consent.guard';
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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AppointmentsService } from './appointments.service';
import {
  CancelAppointmentDto,
  CancelByConsultantDto,
  ConsultantNotesDto,
  CreateAppointmentDto,
  RescheduleAppointmentDto,
} from './dto/appointment.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Appointments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(
    private appointmentsService: AppointmentsService,
  ) {}

  @Post()
  @NeedsConsent()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Book a new appointment' })
  async create(
    @CurrentUser() user: any,
    @Body() dto: CreateAppointmentDto,
  ) {
    const appointment = await this.appointmentsService.create(user.id, dto);
    return { data: appointment };
  }

  @Get()
  @ApiOperation({ summary: 'List user appointments' })
  async findAll(
    @CurrentUser() user: any,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('status') status?: string,
    @Query('domain') domain?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const result = await this.appointmentsService.findAll(user.id, {
      page: parseInt(page),
      limit: parseInt(limit),
      status,
      domain,
      fromDate,
      toDate,
    });
    return { data: result };
  }

  @Get('consultant/my')
  @Roles('CONSULTANT', 'SUPER_ADMIN')
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'List consultant appointments' })
  async findByConsultant(
    @CurrentUser() user: any,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('status') status?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const consultant = await this.getConsultantId(user.id);
    const result = await this.appointmentsService.findByConsultant(consultant, {
      page: parseInt(page),
      limit: parseInt(limit),
      status,
      fromDate,
      toDate,
    });
    return { data: result };
  }

  // Every route below checks that the appointment belongs to this consultant.
  @Get('consultant/:id')
  @ApiOperation({ summary: 'One appointment, as its consultant sees it' })
  async findForConsultant(@CurrentUser() user: any, @Param('id') id: string) {
    return { data: await this.appointmentsService.findForConsultant(id, user.id) };
  }

  @Patch('consultant/:id/notes')
  @ApiOperation({ summary: "Save the consultant's private notes" })
  async updateConsultantNotes(@CurrentUser() user: any, @Param('id') id: string, @Body() body: ConsultantNotesDto) {
    return { data: await this.appointmentsService.updateConsultantNotes(id, user.id, body.notes) };
  }

  @Post('consultant/:id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a consultation as completed' })
  async complete(@CurrentUser() user: any, @Param('id') id: string) {
    return { data: await this.appointmentsService.finish(id, user.id, 'COMPLETED') };
  }

  @Post('consultant/:id/no-show')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record that the customer did not attend' })
  async noShow(@CurrentUser() user: any, @Param('id') id: string) {
    return { data: await this.appointmentsService.finish(id, user.id, 'NO_SHOW') };
  }

  @Post('consultant/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel as the consultant, with a full refund' })
  async cancelByConsultant(@CurrentUser() user: any, @Param('id') id: string, @Body() body: CancelByConsultantDto) {
    return { data: await this.appointmentsService.cancelByConsultant(id, user.id, body.reason) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get appointment details' })
  async findById(@CurrentUser() user: any, @Param('id') id: string) {
    const appointment = await this.appointmentsService.findById(id, user.id);
    return { data: appointment };
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel an appointment' })
  async cancel(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() body: CancelAppointmentDto,
  ) {
    const result = await this.appointmentsService.cancel(
      id,
      user.id,
      body.reason,
      body.requestRefund ?? true,
    );
    return { data: result };
  }

  @Patch(':id/reschedule')
  @ApiOperation({ summary: 'Reschedule an appointment' })
  async reschedule(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() body: RescheduleAppointmentDto,
  ) {
    const result = await this.appointmentsService.reschedule(
      id,
      user.id,
      body.newScheduledAt,
    );
    return { data: result };
  }

  @Get('meeting/:id')
  @ApiOperation({ summary: 'Get a personal link to the video room, for either side' })
  async getMeetingInfo(@CurrentUser() user: any, @Param('id') id: string) {
    return { data: await this.appointmentsService.getJoinLink(id, user.id) };
  }

  private async getConsultantId(userId: string): Promise<string> {
    const consultant = await this.appointmentsService.findConsultantByUserId(userId);
    return consultant.id;
  }
}
