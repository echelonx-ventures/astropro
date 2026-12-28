import { Throttle } from '@nestjs/throttler';
import { NeedsConsent } from '../../common/guards/consent.guard';
import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AiService } from './ai.service';
import { CreateSessionDto, ListSessionsQueryDto, SendMessageDto } from './dto/ai.dto';

@ApiTags('ai')
@Controller('ai')
@UseGuards(RolesGuard)
@ApiBearerAuth()
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('sessions')
  @NeedsConsent()
  @ApiOperation({ summary: 'Create a chat session for a consultation domain' })
  createSession(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateSessionDto) {
    return this.aiService.createSession(req.user.id, dto);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List my chat sessions' })
  listSessions(@Req() req: { user: AuthenticatedUser }, @Query() query: ListSessionsQueryDto) {
    return this.aiService.listSessions(req.user.id, query);
  }

  @Get('sessions/:id')
  @ApiOperation({ summary: 'Get a session with its messages' })
  getSession(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.aiService.getSession(req.user.id, id);
  }

  @Post('sessions/:id/messages')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @NeedsConsent()
  @ApiOperation({ summary: 'Send a message and receive the assistant reply' })
  sendMessage(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.aiService.sendMessage(req.user.id, id, dto);
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Archive a chat session' })
  archiveSession(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.aiService.archiveSession(req.user.id, id);
  }
}