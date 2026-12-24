'use client';

import { useState } from 'react';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { consultantsApi } from '@/lib/api';
import type { IdentityDocument, KycDocumentType } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate, humanize } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

const TYPES: KycDocumentType[] = ['PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENSE', 'PROFESSIONAL_LICENSE'];
const MAX_BYTES = 10 * 1024 * 1024;

/** The papers sent with an application, and a form to send another. */
export function IdentityDocuments({ documents }: { documents: IdentityDocument[] }) {
  const t = useT();
  const [type, setType] = useState<KycDocumentType>('PASSPORT');
  const [number, setNumber] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const isTooLarge = file !== null && file.size > MAX_BYTES;

  const send = useAction(() => consultantsApi.submitIdentityDocument(file!, type, number.trim()), {
    success: t('Document sent'),
    onSuccess: () => {
      setNumber('');
      setFile(null);
      setFormKey((key) => key + 1); // A file input can only be emptied by drawing it again.
    },
  });

  return (
    <div className="space-y-6">
      {documents.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {documents.map((document) => (
            <li key={document.id} className="flex items-start justify-between gap-4 p-3 text-sm">
              <div>
                <p className="font-medium">{t(humanize(document.documentType))}</p>
                <p className="text-muted-foreground">{t('Sent {createdAt}', { createdAt: formatDate(document.createdAt) })}</p>
                {document.reviewNotes && <p className="mt-1">{document.reviewNotes}</p>}
              </div>
              <StatusBadge status={document.status} label={document.status === 'PENDING' ? t('In review') : undefined} />
            </li>
          ))}
        </ul>
      )}

      <form
        key={formKey}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate(undefined);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="document-type">{t('Document')}</Label>
            <select
              id="document-type"
              value={type}
              onChange={(event) => setType(event.target.value as KycDocumentType)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(humanize(value))}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="document-number">{t('Document number')}</Label>
            <Input
              id="document-number"
              value={number}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => setNumber(event.target.value)}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="document-file">{t('File (PDF, JPG or PNG, up to 10 MB)')}</Label>
          <Input
            id="document-file"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          {isTooLarge && <p className="text-sm text-destructive">{t('This file is larger than 10 MB.')}</p>}
        </div>
        <Button type="submit" disabled={!file || isTooLarge || !number.trim() || send.isPending}>
          {send.isPending ? t('Sending…') : t('Send document')}
        </Button>
        <p className="text-xs text-muted-foreground">{t('Documents are stored encrypted and only seen by our review team.')}</p>
      </form>
    </div>
  );
}
