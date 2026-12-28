import { RedisService } from './redis.service';

it('says goodbye to Redis only where it is there to hear it', async () => {
  const client = (status: string) => ({ status, quit: jest.fn().mockResolvedValue('OK'), disconnect: jest.fn() });
  const [there, away] = [client('ready'), client('reconnecting')];
  const service = new RedisService({} as any);
  Object.assign(service, { client: there, subscribers: [away] });
  await service.onModuleDestroy();
  expect([there.quit, there.disconnect, away.quit, away.disconnect].map((mock) => mock.mock.calls.length)).toEqual([1, 0, 0, 1]);
});
