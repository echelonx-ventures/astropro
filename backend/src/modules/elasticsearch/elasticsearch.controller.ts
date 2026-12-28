import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '@prisma/client';
import { ElasticsearchService } from './elasticsearch.service';
import { ReindexDto } from './dto/reindex.dto';
import { SearchConsultantsDto } from './dto/search.dto';
import { QueueService } from '../../queue/queue.service';

@ApiTags('search')
@Controller('search')
@UseGuards(RolesGuard)
export class ElasticsearchController {
  constructor(
    private readonly searchService: ElasticsearchService,
    private readonly queueService: QueueService,
  ) {}

  @Get('status')
  @Public()
  @ApiOperation({ summary: 'Whether the search engine is configured' })
  status() {
    return { engine: this.searchService.enabled ? 'elasticsearch' : 'postgres' };
  }

  @Post('consultants')
  @Public()
  @ApiOperation({ summary: 'Search consultants (Elasticsearch with Postgres fallback)' })
  searchConsultants(@Body() dto: SearchConsultantsDto) {
    return this.searchService.searchConsultants(dto);
  }

  @Post('index/consultants')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reindex consultants into the search engine (admin)' })
  async reindex() {
    return this.searchService.indexConsultants();
  }

  @Post('index/consultants/async')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Queue async reindex of consultants (admin)' })
  async reindexAsync(@Body() body: ReindexDto) {
    await this.queueService.addSearchIndexingJob({
      type: 'consultants',
      forceReindex: body.forceReindex,
    });
    return { message: 'Search indexing job queued', type: 'consultants' };
  }

  @Post('index/all/async')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Queue async reindex of all entities (admin)' })
  async reindexAllAsync(@Body() body: ReindexDto) {
    await this.queueService.addSearchIndexingJob({
      type: 'all',
      forceReindex: body.forceReindex,
    });
    return { message: 'Search indexing job queued', type: 'all' };
  }
}