import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** Open (or reuse) a conversation with a consultant. */
export class OpenConversationDto {
  @ApiProperty({ description: 'Target consultant id' })
  @IsString()
  @IsNotEmpty()
  consultantId!: string;
}

/** Send a message inside an existing conversation. */
export class SendMessageDto {
  @ApiProperty({ description: 'Message body (1..2000 chars by default)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body!: string;
}