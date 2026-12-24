import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AiController } from '../../modules/ai/ai.controller';
import { AppointmentsController } from '../../modules/appointments/appointments.controller';
import { ConsultantsController } from '../../modules/consultants/consultants.controller';
import { DocumentsController } from '../../modules/documents/documents.controller';
import { MessagingController } from '../../modules/messaging/messaging.controller';
import { PaymentsController } from '../../modules/payments/payments.controller';
import { ConsentsService } from '../../modules/platform-settings/consents.service';
import { ConsentGuard } from './consent.guard';

const request = { version: 'v2', createdAt: new Date('2030-01-02') };
let current: string;
const findFirst = jest.fn();
const consents = new ConsentsService(
  { consent: { findFirst } } as any,
  { consentRequest: (page: string) => (page === 'terms' ? request : null), legalText: () => ({ version: current }) } as any,
);
const guard = new ConsentGuard(new Reflector(), consents);
const enter = (controller: any, handler: string, user: object | undefined = { id: 'u', role: 'CLIENT' }) =>
  guard.canActivate({
    getHandler: () => controller.prototype[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as any);

beforeEach(() => {
  current = 'v2';
  findFirst.mockReset().mockResolvedValue(null);
});

it.each([
  [AppointmentsController, 'create'],
  [PaymentsController, 'createCheckout'],
  [ConsultantsController, 'create'],
  [ConsultantsController, 'createReview'],
  [AiController, 'createSession'],
  [AiController, 'sendMessage'],
  [DocumentsController, 'upload'],
  [MessagingController, 'openConversation'],
  [MessagingController, 'sendMessage'],
])('%p.%s waits for the new terms', async (controller: any, handler) => {
  await expect(enter(controller, handler)).rejects.toThrow(ForbiddenException);
  findFirst.mockResolvedValue({ id: 'consent' });
  await expect(enter(controller, handler)).resolves.toBe(true);
});

it('leaves reading alone, and people who work for the site', async () => {
  await expect(enter(AppointmentsController, 'findAll')).resolves.toBe(true);
  await expect(enter(AppointmentsController, 'create', { id: 'u', role: 'ADMIN' })).resolves.toBe(true);
  await expect(enter(AppointmentsController, 'create', { id: 'u', role: 'SUPER_ADMIN' })).resolves.toBe(true);
  await expect(enter(AppointmentsController, 'create', { id: 'u', role: 'CONSULTANT' })).rejects.toThrow('new terms');
});

it('counts whatever was accepted since the request, and shows the version of now', async () => {
  current = 'v3'; // Changed again, without asking anybody.
  expect(await consents.pending({ id: 'u', role: 'CLIENT' })).toEqual([{ page: 'terms', version: 'v3' }]);
  expect(findFirst.mock.calls[0][0].where).toMatchObject({
    userId: 'u',
    status: 'GRANTED',
    OR: [{ version: 'v2' }, { grantedAt: { gte: request.createdAt } }],
  });
});
