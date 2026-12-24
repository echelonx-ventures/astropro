'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { DataTable, DataView, EmptyState, PageHeader, Pager } from '@/components/data-view';
import { SiteHeader } from '@/components/layout/site-header';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import { documentsApi } from '@/lib/api';
import type { Document } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate, saveFile } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';
import type { T } from '@/lib/i18n/translate';

const PER_PAGE = 10;
const MAX_MB = 10;
/** The types the server takes unless DOCUMENTS_ALLOWED_MIME_TYPES says otherwise. */
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.jpg,.jpeg,.png';

export default function DocumentsPage() {
  const t = useT();
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [sharing, setSharing] = useState<string | null>(null);
  const [request, setRequest] = useState<Confirmation | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isLoading && !user) router.push('/login?callbackUrl=/documents&reauth=1');
  }, [user, isLoading, router]);

  const query = useQuery({
    queryKey: ['my-documents', page],
    queryFn: () => documentsApi.list({ page, limit: PER_PAGE }),
    placeholderData: keepPreviousData,
    enabled: Boolean(user),
  });
  const upload = useAction((file: File) => documentsApi.upload(file), {
    success: t('Document uploaded'),
    onSuccess: () => setPage(1),
  });
  const download = useAction(async ({ id, name, mimeType }: Document) =>
    saveFile(await documentsApi.download(id), mimeType, name),
  );
  const remove = useAction((id: string) => documentsApi.delete(id), {
    success: t('Document deleted'),
    // The last one on a page takes the page with it.
    onSuccess: () => query.data?.items.length === 1 && setPage(Math.max(1, page - 1)),
  });

  const choose = (file?: File) => {
    if (picker.current) picker.current.value = ''; // So that the same file can be chosen again.
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) {
      toast({ title: t('This file is too large'), description: t('Up to {MAX_MB} MB is possible.', { MAX_MB }), variant: 'destructive' });
      return;
    }
    upload.mutate(file);
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label={t('Loading')}>
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Taken from the list, so that the dialog follows each change.
  const shared = query.data?.items.find(({ id }) => id === sharing);

  return (
    <>
    <SiteHeader />
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <PageHeader title={t('Documents')} description={t('Only you and the people you share with can open these files.')}>
        <input
          ref={picker}
          type="file"
          accept={ACCEPT}
          className="hidden"
          aria-label={t('File to upload')}
          onChange={(event) => choose(event.target.files?.[0])}
        />
        <Button disabled={upload.isPending} onClick={() => picker.current?.click()}>
          {upload.isPending ? t('Uploading…') : t('Upload document')}
        </Button>
      </PageHeader>
      <p className="text-sm text-muted-foreground">{t('PDF, Word, Excel, CSV, text or image, up to {MAX_MB} MB.', { MAX_MB })}</p>

      <Card>
        <DataView query={query}>
          {({ items, totalPages }) =>
            items.length === 0 ? (
              <EmptyState title={t('No documents yet')}>{t('Files you upload or that are shared with you appear here.')}</EmptyState>
            ) : (
              <>
                <DataTable head={[t('Name'), '']}>
                  {items.map((document) => (
                    <tr key={document.id}>
                      <td className="min-w-40 break-words">
                        {document.name}
                        <div className="text-xs text-muted-foreground">
                          {t('{date} · {size} KB', { date: formatDate(document.createdAt), size: Math.max(1, Math.round(document.sizeBytes / 1024)) })}
                        </div>
                        <div className="text-xs text-muted-foreground">{sharingNote(document, t)}</div>
                      </td>
                      <td>
                        <div className="flex flex-col items-stretch justify-end gap-2 sm:flex-row">
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={t('Download {name}', { name: document.name })}
                            disabled={!document.canDownload || download.isPending}
                            onClick={() => download.mutate(document)}
                          >
                            {t('Download')}
                          </Button>
                          {document.isOwner && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                aria-label={t('Share {name}', { name: document.name })}
                                onClick={() => setSharing(document.id)}
                              >
                                {t('Share')}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                aria-label={t('Delete {name}', { name: document.name })}
                                onClick={() =>
                                  setRequest({
                                    title: t('Delete {name}?', { name: document.name }),
                                    description: t('You and everyone you shared it with lose access. This cannot be undone.'),
                                    confirm: t('Delete'),
                                    destructive: true,
                                    run: () => remove.mutateAsync(document.id),
                                  })
                                }
                              >
                                {t('Delete')}
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </DataTable>
                <Pager page={page} totalPages={totalPages} onChange={setPage} />
              </>
            )
          }
        </DataView>
      </Card>

      <Dialog open={shared !== undefined} onOpenChange={(open) => !open && setSharing(null)}>
        {shared && <ShareForm key={shared.id} document={shared} onClose={() => setSharing(null)} />}
      </Dialog>
      <ConfirmDialog request={request} onClose={() => setRequest(null)} />
    </div>
    </>
  );
}

function sharingNote({ isOwner, ownerName, sharedWith }: Document, t: T): string {
  if (!isOwner) return t('Shared by {name}', { name: ownerName });
  return sharedWith.length > 0 ? t('Shared with {names}', { names: sharedWith.map(({ name }) => name).join(', ') }) : '';
}

const BY_EMAIL = 'email';

function ShareForm({ document, onClose }: { document: Document; onClose: () => void }) {
  const t = useT();
  const contacts = useQuery({ queryKey: ['document-contacts'], queryFn: documentsApi.contacts });
  const [chosen, setChosen] = useState('');
  const [email, setEmail] = useState('');
  const people = (contacts.data ?? []).filter(({ id }) => !document.sharedWith.some((share) => share.id === id));
  // With nobody to choose from, only the email field is left.
  const person = people.some(({ id }) => id === chosen) ? chosen : '';
  const isByEmail = chosen === BY_EMAIL || (!contacts.isLoading && people.length === 0);
  const recipient = isByEmail ? email.trim() : person;

  const share = useAction(() => documentsApi.share(document.id, recipient), {
    success: t('Document shared'),
    onSuccess: () => {
      setChosen('');
      setEmail('');
    },
  });
  const unshare = useAction((userId: string) => documentsApi.unshare(document.id, userId), {
    success: t('No longer shared'),
  });

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="break-words">{t('Share {name}', { name: document.name })}</DialogTitle>
        <DialogDescription>{t('They can download the file until you stop sharing it.')}</DialogDescription>
      </DialogHeader>

      {document.sharedWith.length > 0 && (
        <ul className="divide-y rounded-lg border" aria-label={t('Shared with')}>
          {document.sharedWith.map(({ id, name }) => (
            <li key={id} className="flex items-center justify-between gap-2 px-3 py-1 text-sm">
              {name}
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('Stop sharing with {name}', { name })}
                disabled={unshare.isPending}
                onClick={() => unshare.mutate(id)}
              >
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          share.mutate(undefined);
        }}
      >
        {people.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="share-person">{t('Share with')}</Label>
            <select
              id="share-person"
              value={isByEmail ? BY_EMAIL : person}
              onChange={(event) => setChosen(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">{t('Choose a person')}</option>
              {people.map(({ id, firstName, lastName }) => (
                <option key={id} value={id}>
                  {firstName} {lastName}
                </option>
              ))}
              <option value={BY_EMAIL}>{t('Someone else, by email')}</option>
            </select>
          </div>
        )}
        {isByEmail && (
          <div className="space-y-2">
            <Label htmlFor="share-email">{t('Email of their account')}</Label>
            <Input
              id="share-email"
              type="email"
              required
              maxLength={255}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('Close')}
          </Button>
          <Button type="submit" disabled={!recipient || share.isPending}>
            {share.isPending ? t('Sharing…') : t('Share')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
