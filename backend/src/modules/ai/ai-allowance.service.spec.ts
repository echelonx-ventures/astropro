import { AiAllowance } from './ai-allowance.service';

function setup(most: number) {
  const counts = new Map<string, number>();
  const redis = { increment: async (key: string) => (counts.set(key, (counts.get(key) ?? 0) + 1), counts.get(key)!) };
  return new AiAllowance(redis as any, { getNumber: async () => most } as any);
}

describe('AiAllowance', () => {
  it('counts questions for each person', async () => {
    const allowance = setup(2);
    await allowance.useMessage('a');
    await allowance.useMessage('a');
    await expect(allowance.useMessage('a')).rejects.toMatchObject({ status: 429 });
    await expect(allowance.useMessage('b')).resolves.toBeUndefined();
  });

  it('counts photos for everybody together, also when they come at the same moment', async () => {
    const allowance = setup(3);
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => allowance.usePhoto()));
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(3);
  });
});
