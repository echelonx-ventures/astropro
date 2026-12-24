import { WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { MAIN_TENANT_ID, runInTenant, type TenantScope } from '../database/tenant-scope';

/** A worker whose jobs belong to the tenant they were made for. QueueService notes it in every job. */
export abstract class TenantWorker<Data> extends WorkerHost {
  protected abstract work(job: Job<Data>): Promise<unknown>;

  process(job: Job<Data & { scope?: TenantScope }>): Promise<unknown> {
    // Jobs from before there were tenants belong to the first one.
    return runInTenant(job.data.scope ?? { tenantId: MAIN_TENANT_ID }, () => this.work(job));
  }
}
