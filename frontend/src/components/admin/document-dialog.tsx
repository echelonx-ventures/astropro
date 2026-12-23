'use client';

import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataView } from '@/components/data-view';
import { buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { adminApi } from '@/lib/api';

/** Shows someone's identity paper. The file is fetched only when it is opened. */
export function DocumentDialog({ document, onClose }: { document: { id: string; title: string } | null; onClose: () => void }) {
  return (
    <Dialog open={document !== null} onOpenChange={(open) => !open && onClose()}>
      {document && (
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{document.title}</DialogTitle>
            <DialogDescription>Private document. That you opened it is written to the audit log.</DialogDescription>
          </DialogHeader>
          <DocumentFile id={document.id} title={document.title} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function DocumentFile({ id, title }: { id: string; title: string }) {
  const query = useQuery({
    queryKey: ['admin', 'document-file', id],
    queryFn: () => adminApi.getDocumentFile(id),
    gcTime: 0, // Identity papers do not stay in memory after closing.
    staleTime: Infinity,
  });
  return <DataView query={query}>{(file) => <Preview file={file} title={title} />}</DataView>;
}

function Preview({ file, title }: { file: Blob; title: string }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  if (file.type.startsWith('image/')) {
    // eslint-disable-next-line @next/next/no-img-element -- a local blob cannot go through the image optimizer
    return <img src={url} alt={title} className="mx-auto max-h-[70vh] w-auto rounded border" />;
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className={buttonVariants({ className: 'justify-self-start' })}>
      Open the PDF
    </a>
  );
}
