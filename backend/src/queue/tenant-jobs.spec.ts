import type { Job } from 'bullmq';
import { currentScope, MAIN_TENANT_ID, runInTenant } from '../database/tenant-scope';
import { AnalyticsService } from '../modules/analytics/analytics.service';
import { QueueService } from './queue.service';
import { TenantWorker } from './tenant-worker';

describe('jobs of a tenant', () => {
  const brand = { tenantId: 'brand', siteUrl: 'https://brand.example' };
  class Worker extends TenantWorker<object> {
    protected async work() {
      await new Promise((done) => setTimeout(done, 1));
      return currentScope();
    }
  }
  const process = (data: object) => new Worker().process({ data } as Job);

  it('carry their tenant from where they were made to the worker', async () => {
    const add = jest.fn().mockResolvedValue({});
    const queue = new Proxy({}, { get: () => add });
    const service = new QueueService(...(Array(6).fill(queue) as ConstructorParameters<typeof QueueService>));
    await runInTenant(brand, async () => {
      await service.addNotification({ userId: 'u', type: 't', title: 't', body: 'b', channels: [] } as never);
      await service.addDocumentProcessing({ documentId: 'd' } as never);
      await service.addPaymentRetry({ paymentId: 'p' } as never, 1);
      await service.addAnalyticsJob([]);
      await service.addSearchIndexingJob({ type: 'all' });
      await service.addAppointmentReminder({ appointmentId: 'a' } as never, 1);
    });
    expect(add).toHaveBeenCalledTimes(6);
    for (const [, data] of add.mock.calls) expect(await process(data)).toEqual(brand);
  });

  it('from before there were tenants belong to the first one', async () => {
    expect(await process({})).toEqual({ tenantId: MAIN_TENANT_ID });
  });

  it('do not mix the events of two tenants', async () => {
    const made: Array<[string, string[]]> = [];
    const service = new AnalyticsService({} as never, {
      addAnalyticsJob: async (events: Array<{ event: string }>) => void made.push([currentScope().tenantId, events.map(({ event }) => event)]),
    } as never);
    await runInTenant(brand, () => service.trackEvents({ events: [{ event: 'a' }] }));
    await runInTenant({ tenantId: 'other' }, () => service.trackEvent({ event: 'b' }));
    await runInTenant(brand, () => service.trackEvent({ event: 'c' }));
    await service.onModuleDestroy();
    expect(made).toEqual([['brand', ['a', 'c']], ['other', ['b']]]);
  });
});
