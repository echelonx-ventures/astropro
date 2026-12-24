import { NeedsConsent } from '../../common/guards/consent.guard';
import { Controller, Get, Post, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MessagingService } from './messaging.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OpenConversationDto, SendMessageDto } from './dto/messaging.dto';

@ApiTags('Messaging')
@Controller('messages')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MessagingController {
  constructor(private messagingService: MessagingService) {}

  @Post('conversations')
  @NeedsConsent()
  @ApiOperation({ summary: 'Open (or reuse) a conversation with a consultant' })
  async openConversation(@CurrentUser() user: any, @Body() dto: OpenConversationDto) {
    const conversation = await this.messagingService.openConversation(user.id, dto.consultantId);
    return { data: conversation };
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List the caller conversations, newest activity first' })
  async listConversations(@CurrentUser() user: any) {
    const conversations = await this.messagingService.listConversations(user.id);
    return { data: conversations };
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: 'List a conversation messages (participants only)' })
  async listMessages(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ) {
    const messages = await this.messagingService.listMessages(
      user.id,
      id,
      limit ? parseInt(limit, 10) : 50,
    );
    return { data: messages };
  }

  @Post('conversations/:id/messages')
  @NeedsConsent()
  @ApiOperation({ summary: 'Send a message in a conversation' })
  async sendMessage(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    const message = await this.messagingService.sendMessage(user.id, id, dto);
    return { data: message };
  }

  @Post('conversations/:id/read')
  @ApiOperation({ summary: 'Mark a conversation messages as read' })
  async markRead(@CurrentUser() user: any, @Param('id') id: string) {
    const result = await this.messagingService.markConversationRead(user.id, id);
    return { data: result };
  }
}