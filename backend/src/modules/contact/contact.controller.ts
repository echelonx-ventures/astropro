import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { ContactDto } from './contact.dto';
import { ContactService } from './contact.service';

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
  constructor(private contact: ContactService) {}

  /** Open to everyone, so a few messages an hour per address is all it takes. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a message to support' })
  send(@Body() body: ContactDto) {
    return this.contact.send(body);
  }
}
