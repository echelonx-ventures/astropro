import { pbkdf2Sync } from 'crypto';
import { hashSeedPassword } from '../../../prisma/password-hash';
import { PasswordService } from './password.service';

describe('seed password hash', () => {
  it('can be verified by the login password service', async () => {
    const stored = hashSeedPassword('Correct-Horse-1!');
    const service = new PasswordService();

    await expect(service.verify('Correct-Horse-1!', stored)).resolves.toBe(true);
    await expect(service.verify('wrong', stored)).resolves.toBe(false);
    expect(service.isOutdated(stored)).toBe(false);
  });

  it('still verifies a hash from before the number of iterations was raised, and says that it is old', async () => {
    const stored = `{salt:abcd,hash:${pbkdf2Sync('Correct-Horse-1!', 'abcd', 100_000, 64, 'sha256').toString('hex')}}`;
    const service = new PasswordService();

    await expect(service.verify('Correct-Horse-1!', stored)).resolves.toBe(true);
    await expect(service.verify('wrong', stored)).resolves.toBe(false);
    expect(service.isOutdated(stored)).toBe(true);
    expect(service.isOutdated(await service.hash('x'))).toBe(false);
  });
});
