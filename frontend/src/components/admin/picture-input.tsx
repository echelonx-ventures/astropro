'use client';

import { API_URL } from '@/lib/api-url';
import { useAction } from '@/lib/hooks/use-action';

export type Upload = (file: File) => Promise<{ path: string }>;

/** Uploads at once, but the site shows the picture only after saving. */
export function PictureInput({ value, onChange, onUpload, ...input }: { id: string; value?: string; disabled?: boolean; 'aria-describedby'?: string; onChange: (path: string) => void; onUpload?: Upload }) {
  const upload = useAction(async (file: File) => {
    if (onUpload) onChange((await onUpload(file)).path);
  });
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value && <img src={API_URL + value} alt="" className="h-10 w-auto max-w-40 rounded border object-contain p-1" />}
      <input
        {...input}
        type="file"
        accept="image/png,image/jpeg"
        className="min-w-0 max-w-full text-sm"
        onChange={({ target }) => {
          if (target.files?.[0]) upload.mutate(target.files[0]);
          target.value = ''; // The same file can be chosen again.
        }}
      />
      {upload.isPending && <span className="text-sm text-muted-foreground">Uploading…</span>}
    </div>
  );
}
