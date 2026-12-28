import { databaseUrl } from '../database/prisma.service';
import { secondsFromEnv } from './duration';

describe('values from the environment', () => {
  afterEach(() => delete process.env.TEST_TIME);

  it('reads times', () => {
    expect(secondsFromEnv('TEST_TIME', '15m')).toBe(900);
    process.env.TEST_TIME = '7d';
    expect(secondsFromEnv('TEST_TIME', '15m')).toBe(604_800);
  });

  it.each(['15 minutes', '900', '0m', '-1d'])('stops the start on "%s"', (text) => {
    process.env.TEST_TIME = text;
    expect(() => secondsFromEnv('TEST_TIME', '15m')).toThrow('TEST_TIME');
  });

  it('adds the size of the pool to the address of the database', () => {
    const address = 'postgresql://me:p%40ss@db:5432/site?schema=public';
    expect(databaseUrl({ DATABASE_URL: address })).toBe(address);
    expect(databaseUrl({ DATABASE_URL: address, DATABASE_POOL_SIZE: '20' })).toBe(`${address}&connection_limit=20`);
    expect(databaseUrl({ DATABASE_URL: `${address}&connection_limit=5`, DATABASE_POOL_SIZE: '20' })).toBe(`${address}&connection_limit=5`);
    expect(() => databaseUrl({ DATABASE_URL: address, DATABASE_POOL_SIZE: 'many' })).toThrow('DATABASE_POOL_SIZE');
  });
});
