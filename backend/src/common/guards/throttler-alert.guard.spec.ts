import { Controller, Get, INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { ThrottlerAlertGuard } from './throttler-alert.guard';

@Controller()
class PingController {
  @Get('ping')
  ping() {
    return 'pong';
  }

  @Get('other')
  other() {
    return 'other';
  }
}

describe('ThrottlerAlertGuard', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }]),
      ],
      controllers: [PingController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerAlertGuard }],
    })
      .setLogger(false as never)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  it('uses the limit of the module, and answers 429 instead of failing', async () => {
    await request(app.getHttpServer()).get('/ping').expect(200);
    await request(app.getHttpServer()).get('/ping').expect(200);
    const refused = await request(app.getHttpServer()).get('/ping').expect(429);
    expect(refused.body.message).toMatch(/^Too many attempts/);
  });

  it('reports a visitor who goes on and on only once', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    for (let i = 0; i < 20; i++) await request(app.getHttpServer()).get('/other').expect(i < 2 ? 200 : 429);
    expect(warn.mock.calls.filter(([text]) => String(text).includes('/other'))).toHaveLength(1);
    warn.mockRestore();
  });
});
