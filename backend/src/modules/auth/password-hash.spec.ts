import { hashSeedPassword } from '../../../prisma/password-hash';
import { PasswordService } from './password.service';

describe('seed password hash', () => {
  it('can be verified by the login password service', async () => {
    const stored = hashSeedPassword('Correct-Horse-1!');
    const service = new PasswordService();

    await expect(service.verify('Correct-Horse-1!', stored)).resolves.toBe(true);
    await expect(service.verify('wrong', stored)).resolves.toBe(false);
  });
});
