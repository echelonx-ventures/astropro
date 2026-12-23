import { readFileSync } from 'fs';
import { join } from 'path';
import { secretFromEnv } from './production-secret';

describe('secretFromEnv', () => {
  const { NODE_ENV } = process.env;
  afterEach(() => {
    process.env.NODE_ENV = NODE_ENV;
    delete process.env.SOME_SECRET;
  });
  const read = (value: string | undefined, environment: string) => {
    process.env.NODE_ENV = environment;
    if (value !== undefined) process.env.SOME_SECRET = value;
    return secretFromEnv('SOME_SECRET', 'for-development');
  };

  it('has a fallback in development only', () => {
    expect(read(undefined, 'development')).toBe('for-development');
    expect(() => read(undefined, 'production')).toThrow('setup.sh');
  });

  it('accepts a real secret', () => {
    expect(read('9f86d081884c7d65', 'production')).toBe('9f86d081884c7d65');
  });

  it('refuses every value of our example files in production', () => {
    const names = /^(APP_SECRET|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|CRYPTO_MASTER_KEY)=(.+)$/gm;
    const examples = ['../../.env.example', '../../../.env.example'].flatMap((file) => [
      ...readFileSync(join(__dirname, file), 'utf8').matchAll(names),
    ]);
    expect(examples.length).toBe(8);
    for (const [, , value] of examples) expect(() => read(value, 'production')).toThrow('example');
  });
});
