import { TenantWorker } from '../tenant-worker';
import { Processor, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentRetryJob } from '../queue.service';
import { PaymentsService } from '../../modules/payments/payments.service';

/** Asks the gateway again about unfinished checkouts and refunds. */
@Processor('payment-retry')
@Injectable()
export class PaymentRetryProcessor extends TenantWorker<PaymentRetryJob> {
  private readonly logger = new Logger(PaymentRetryProcessor.name);

  constructor(private paymentsService: PaymentsService) {
    super();
  }

  protected async work(job: Job<PaymentRetryJob>): Promise<void> {
    await this.paymentsService.recheck(job.data);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<PaymentRetryJob>, error: Error) {
    this.logger.error(`Recheck of payment ${job.data.paymentId} failed: ${error.message}`);
  }
}
