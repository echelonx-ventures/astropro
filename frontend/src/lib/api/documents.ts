import { api } from './client';
import { toFlatPage, type ApiFlatPage } from './mappers';
import type { Document, DocumentContact, PaginatedResponse } from './types';
import { toQuery } from '@/lib/utils/format';

export const documentsApi = {
  async list(filters: { page?: number; limit?: number } = {}): Promise<PaginatedResponse<Document>> {
    return toFlatPage(await api.get<ApiFlatPage<Document>>(`/documents${toQuery(filters)}`));
  },

  /** The server encrypts the file and decides where it is stored. */
  async upload(file: File): Promise<void> {
    const form = new FormData();
    form.append('name', file.name); // The name in the file part arrives garbled when it is not English.
    form.append('file', file);
    await api.upload('/documents/upload', form);
  },

  async download(id: string): Promise<Blob> {
    return api.file(`/documents/${id}/download`);
  },

  async contacts(): Promise<DocumentContact[]> {
    return api.get('/documents/contacts');
  },

  /** sharedWith: a user id or an email address. */
  async share(id: string, sharedWith: string): Promise<void> {
    await api.post(`/documents/${id}/share`, { sharedWith, accessLevel: 'DOWNLOAD' });
  },

  async unshare(id: string, userId: string): Promise<void> {
    await api.delete(`/documents/${id}/share/${userId}`);
  },

  async delete(id: string): Promise<void> {
    await api.delete(`/documents/${id}`);
  },
};
