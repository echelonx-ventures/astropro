import { ElasticsearchService } from './elasticsearch.service';

it('searches only in the fields that are switched on', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const db: any = { consultant: { findMany, count: async () => 0 } };
  const service = new ElasticsearchService(db, { get: () => undefined } as any, { fieldIds: () => ['TAX', 'PETS'], currencyCodes: () => ['INR'] } as any);
  const searched = async (domain?: string) => {
    await service.searchConsultants({ domain });
    return findMany.mock.lastCall[0].where.domain;
  };
  expect([await searched(), await searched('PETS'), await searched('OFF')]).toEqual([{ in: ['TAX', 'PETS'] }, { in: ['PETS'] }, { in: [] }]);
});
