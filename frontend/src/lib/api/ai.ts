import { api } from './client';
import type { AiMessage, AiSession, CreateSessionDto } from './types';
import { toQuery } from '@/lib/utils/format';

export const aiApi = {
  async createSession(data: CreateSessionDto): Promise<AiSession> {
    return api.post('/ai/sessions', data);
  },

  /** Without the messages. */
  async listSessions(filters: { page: number; limit: number }): Promise<{ items: AiSession[]; pages: number }> {
    return api.get(`/ai/sessions${toQuery(filters)}`);
  },

  async getSession(id: string): Promise<AiSession & { messages: AiMessage[] }> {
    return api.get(`/ai/sessions/${id}`);
  },

  /** Answers when the reply is there. */
  async sendMessage(sessionId: string, content: string): Promise<void> {
    await api.post(`/ai/sessions/${sessionId}/messages`, { content });
  },

  async archiveSession(id: string): Promise<void> {
    await api.delete(`/ai/sessions/${id}`);
  },
};