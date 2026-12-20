import { api } from './client';

export interface Conversation {
  id: string;
  userId: string;
  consultantId: string;
  lastMessageAt: string;
  createdAt: string;
  user?: { id: string; firstName: string; lastName: string; email: string };
  consultant?: {
    id: string;
    userId: string;
    user?: { firstName: string; lastName: string; email: string };
  };
  _count?: { messages: number };
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export const messagingApi = {
  /** Open (or reuse) a conversation with a consultant. */
  async openConversation(consultantId: string): Promise<Conversation> {
    return api.post<Conversation>('/messages/conversations', { consultantId });
  },

  /** List the caller's conversations, newest activity first. */
  async listConversations(): Promise<Conversation[]> {
    return api.get<Conversation[]>('/messages/conversations');
  },

  /** List a conversation's messages, oldest first. */
  async listMessages(conversationId: string, limit = 50): Promise<ConversationMessage[]> {
    return api.get<ConversationMessage[]>(
      `/messages/conversations/${conversationId}/messages?limit=${limit}`,
    );
  },

  /** Send a message in a conversation. */
  async sendMessage(conversationId: string, body: string): Promise<ConversationMessage> {
    return api.post<ConversationMessage>(
      `/messages/conversations/${conversationId}/messages`,
      { body },
    );
  },

  /** Mark a conversation's unread messages as read. */
  async markRead(conversationId: string): Promise<{ marked: number; conversationId: string }> {
    return api.post<{ marked: number; conversationId: string }>(
      `/messages/conversations/${conversationId}/read`,
      {},
    );
  },
};