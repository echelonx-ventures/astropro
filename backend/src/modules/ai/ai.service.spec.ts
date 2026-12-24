import { NotFoundException } from '@nestjs/common';
import { AiService } from './ai.service';

describe('AiService and fields', () => {
  function setup() {
    const db: any = {
      aiChatSession: { create: jest.fn(async ({ data }: any) => data), findFirst: async () => ({ id: 's', status: 'ACTIVE', domain: 'TAX' }) },
      aiChatMessage: { findMany: jest.fn() },
    };
    const requireField = jest.fn((id: string, use: string) => {
      if (id !== 'PETS' || use !== 'aiChat') throw new NotFoundException('This is not offered here');
    });
    return { db, service: new AiService(db, {} as any, { getBoolean: async () => true, requireField } as any) };
  }

  it('starts a chat only for a field that has it', async () => {
    const { db, service } = setup();
    await expect(service.createSession('u', { domain: 'TAX' })).rejects.toThrow('not offered');
    expect(db.aiChatSession.create).not.toHaveBeenCalled();
    await expect(service.createSession('u', { domain: 'PETS' })).resolves.toMatchObject({ domain: 'PETS' });
  });

  it('stops an earlier chat once its field no longer has it', async () => {
    const { db, service } = setup();
    await expect(service.sendMessage('u', 's', { content: 'Hi' })).rejects.toThrow('not offered');
    expect(db.aiChatMessage.findMany).not.toHaveBeenCalled();
  });
});
