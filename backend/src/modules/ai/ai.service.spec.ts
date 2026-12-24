import { NotFoundException } from '@nestjs/common';
import { AiService } from './ai.service';

describe('AiService and fields', () => {
  function setup() {
    const db: any = {
      user: { findUnique: async () => ({ country: 'FR', locale: 'hi' }) },
      aiChatSession: { create: jest.fn(async ({ data }: any) => data), findFirst: async () => ({ id: 's', status: 'ACTIVE', domain: 'TAX' }) },
      aiChatMessage: { findMany: jest.fn() },
    };
    const requireCountry = jest.fn();
    const requireField = jest.fn((id: string, use: string) => {
      if (id !== 'PETS' || use !== 'aiChat') throw new NotFoundException('This is not offered here');
    });
    return { db, service: new AiService(db, {} as any, { getBoolean: async () => true, requireField, requireCountry, languageFor: (code: string) => code, fieldName: (id: string) => id } as any), requireCountry };
  }

  it('starts a chat only for a field that has it', async () => {
    const { db, service } = setup();
    await expect(service.createSession('u', { domain: 'TAX' })).rejects.toThrow('not offered');
    expect(db.aiChatSession.create).not.toHaveBeenCalled();
    await expect(service.createSession('u', { domain: 'PETS' })).resolves.toMatchObject({ domain: 'PETS' });
  });

  it('answers in the language of the customer', async () => {
    const { db, service } = setup();
    db.aiChatSession.findFirst = async () => ({ id: 's', status: 'ACTIVE', domain: 'PETS' });
    db.aiChatMessage.findMany = async () => [];
    db.promptTemplate = { findFirst: async () => null };
    const complete = jest.spyOn(service as any, 'complete').mockRejectedValue(new Error('enough'));
    await expect(service.sendMessage('u', 's', { content: 'Hi' })).rejects.toThrow('enough');
    expect(complete.mock.calls[0][0]).toContain('Answer in Hindi');
  });

  it('is only for customers from where the site works', async () => {
    const { db, service, requireCountry } = setup();
    requireCountry.mockImplementation(() => {
      throw new Error('not in France');
    });
    await expect(service.createSession('u', { domain: 'PETS' })).rejects.toThrow('not in France');
    expect(requireCountry).toHaveBeenCalledWith('FR');
    db.aiChatSession.findFirst = async () => ({ id: 's', status: 'ACTIVE', domain: 'PETS' });
    await expect(service.sendMessage('u', 's', { content: 'Hi' })).rejects.toThrow('not in France');
    expect(db.aiChatSession.create).not.toHaveBeenCalled();
  });

  it('stops an earlier chat once its field no longer has it', async () => {
    const { db, service } = setup();
    await expect(service.sendMessage('u', 's', { content: 'Hi' })).rejects.toThrow('not offered');
    expect(db.aiChatMessage.findMany).not.toHaveBeenCalled();
  });
});
