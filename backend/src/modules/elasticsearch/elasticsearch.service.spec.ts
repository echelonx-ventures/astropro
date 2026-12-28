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

it('shows only verified consultants with an active account, with and without a search server', async () => {
  const findMany = jest.fn().mockResolvedValue([]);
  const count = jest.fn().mockResolvedValue(0);
  const service = new ElasticsearchService({ consultant: { findMany, count } } as any, { get: () => undefined } as any, { fieldIds: () => ['TAX'], currencyCodes: () => ['INR'] } as any);
  await service.searchConsultants({});
  await service.indexConsultants();
  const listed = { verificationStatus: 'VERIFIED', user: { status: 'ACTIVE' }, isAvailable: true };
  for (const [{ where }] of [...findMany.mock.calls, ...count.mock.calls]) expect(where).toMatchObject(listed);
  expect(findMany).toHaveBeenCalledTimes(2);
});
