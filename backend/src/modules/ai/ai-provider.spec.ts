import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { AiProviderService } from './ai-provider.service';

/**
 * Tests for AiProviderService — vision extraction of facial features from a
 * base64 photo, feeding the PhysiognomyService.
 *
 * The provider is fully mocked (global fetch): no network is used.
 */
describe('AiProviderService (vision face analysis)', () => {
  let service: AiProviderService;
  const fetchMock = jest.fn();

  const configMock = {
    get: jest.fn((key: string) => {
      const values: Record<string, unknown> = {
        'ai.openaiApiKey': 'test-key',
        'ai.openaiModel': 'gpt-4o-mini',
        'ai.openrouterApiKey': '',
        'ai.openrouterModel': '',
        'ai.temperature': 0.1,
      };
      return values[key];
    }),
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiProviderService,
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();
    service = module.get<AiProviderService>(AiProviderService);
  });

  beforeEach(() => {
    fetchMock.mockReset();
    (global as any).fetch = fetchMock;
  });

  afterAll(() => {
    delete (global as any).fetch;
  });

  const validProviderResponse = {
    faceShape: 'oval',
    foreheadHeight: 'medium',
    eyeShape: 'almond',
    noseShape: 'straight',
    lipShape: 'full',
    chinShape: 'rounded',
    earSize: 'medium',
    skinTone: 'golden',
  };

  function mockProviderJson(content: unknown) {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify(content) } }],
      }),
    });
  }

  it('extracts facial features from a base64 image', async () => {
    mockProviderJson(validProviderResponse);
    const result = await service.analyzeFacePhoto(Buffer.from('fake-image').toString('base64'));
    expect(result.faceShape).toBe('oval');
    expect(result.skinTone).toBe('golden');
  });

  it('sends the image as a data URL to the provider', async () => {
    mockProviderJson(validProviderResponse);
    const b64 = Buffer.from('fake-image').toString('base64');
    await service.analyzeFacePhoto(b64);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[1].content[1].image_url.url).toContain('data:image');
    expect(body.messages[1].content[1].image_url.url).toContain(b64.slice(0, 20));
  });

  it('strips markdown fences from the model response', async () => {
    mockProviderJson({ ...validProviderResponse, faceShape: 'round' });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: '```json\n' + JSON.stringify({ ...validProviderResponse, faceShape: 'round' }) + '\n```',
          },
        }],
      }),
    });
    const result = await service.analyzeFacePhoto('abc');
    expect(result.faceShape).toBe('round');
  });

  it('rejects an empty image buffer', async () => {
    await expect(service.analyzeFacePhoto('')).rejects.toThrow(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects when the model returns an invalid face shape', async () => {
    mockProviderJson({ ...validProviderResponse, faceShape: 'triangle' });
    await expect(service.analyzeFacePhoto('abc')).rejects.toThrow(BadRequestException);
  });

  it('rejects when the model returns non-JSON content', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'I cannot see a face in this image.' } }],
      }),
    });
    await expect(service.analyzeFacePhoto('abc')).rejects.toThrow(BadRequestException);
  });

  it('rejects when no AI provider is configured', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiProviderService,
        {
          provide: ConfigService,
          useValue: { get: () => '' },
        },
      ],
    }).compile();
    const noProvider = module.get<AiProviderService>(AiProviderService);
    await expect(noProvider.analyzeFacePhoto('abc')).rejects.toThrow();
  });

  it('rejects when the provider returns an error status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) });
    await expect(service.analyzeFacePhoto('abc')).rejects.toThrow();
  });
});