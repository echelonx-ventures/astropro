import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

/** A section that is written but never loaded reads as "not configured". */
describe('configuration sections', () => {
  it('app.module loads every section that src/config defines', async () => {
    const sections = Object.values(jest.requireActual<Record<string, any>>('./index'));
    const source = jest
      .requireActual<typeof import('fs')>('fs')
      .readFileSync(require.resolve('../app.module'), 'utf8');
    const loaded = source.slice(source.indexOf('load: ['), source.indexOf(']', source.indexOf('load: [')));
    expect(loaded.match(/\w+Config/g)).toHaveLength(sections.length);
  });

  it('reads the document key from the environment', async () => {
    process.env.DOCUMENTS_ENCRYPTION_KEY = 'k';
    const { documentsConfig } = jest.requireActual('./index');
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ ignoreEnvFile: true, load: [documentsConfig] })],
    }).compile();
    expect(module.get(ConfigService).get('documents.encryptionKey')).toBe('k');
  });
});
