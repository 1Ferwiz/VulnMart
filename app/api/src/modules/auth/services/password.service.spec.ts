
import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hashes passwords using Argon2id', async () => {
    const hash = await service.hash('VulnMartDemo123!');

    expect(hash).not.toBe('VulnMartDemo123!');
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  it('verifies a correct password', async () => {
    const password = 'VulnMartDemo123!';
    const hash = await service.hash(password);

    await expect(service.verify(hash, password)).resolves.toBe(true);
  });

  it('rejects an incorrect password', async () => {
    const hash = await service.hash('VulnMartDemo123!');

    await expect(
      service.verify(hash, 'IncorrectPassword123!'),
    ).resolves.toBe(false);
  });

  it('generates different hashes for identical passwords', async () => {
    const password = 'VulnMartDemo123!';

    const firstHash = await service.hash(password);
    const secondHash = await service.hash(password);

    expect(firstHash).not.toBe(secondHash);
  });
});
