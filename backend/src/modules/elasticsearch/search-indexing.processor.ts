import { TenantWorker } from '../../queue/tenant-worker';
import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ElasticsearchService } from './elasticsearch.service';

export interface SearchIndexingJob {
  type: 'consultants' | 'appointments' | 'all';
  forceReindex?: boolean;
}

@Processor('search-indexing')
@Injectable()
export class SearchIndexingProcessor extends TenantWorker<SearchIndexingJob> {
  private readonly logger = new Logger(SearchIndexingProcessor.name);

  constructor(private elasticsearchService: ElasticsearchService) {
    super();
  }

  protected async work(job: Job<SearchIndexingJob>): Promise<{ indexed: number }> {
    const { type, forceReindex } = job.data;

    this.logger.log(`Starting search indexing job: ${type} (forceReindex: ${forceReindex})`);

    try {
      let totalIndexed = 0;

      if (type === 'consultants' || type === 'all') {
        this.logger.log('Indexing consultants...');
        const result = await this.elasticsearchService.indexConsultants();
        totalIndexed += result.indexed;
        this.logger.log(`Indexed ${result.indexed} consultants`);
      }

      if (type === 'appointments' || type === 'all') {
        this.logger.log('Indexing appointments...');
        // Future: implement appointment indexing
        this.logger.warn('Appointment indexing not yet implemented');
      }

      this.logger.log(`Search indexing job completed. Total indexed: ${totalIndexed}`);
      return { indexed: totalIndexed };
    } catch (error) {
      this.logger.error('Search indexing job failed', error);
      throw error; // Let BullMQ handle retry
    }
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.log(`Search indexing job ${job.id} completed`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, err: Error): void {
    this.logger.error(`Search indexing job ${job.id} failed: ${err.message}`);
  }
}