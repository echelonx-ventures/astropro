'use client';

import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useT } from '@/lib/i18n/use-t';

/** Shown once, right after the codes were made: the server keeps only hashes. */
export function BackupCodes({ codes }: { codes: string[] }) {
  const t = useT();
  const copyAll = async () => {
    await navigator.clipboard.writeText(codes.join('\n'));
    toast({ title: t('Copied'), description: t('Backup codes copied to clipboard') });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t('Save these codes in a safe place. Each one works once if you lose your authenticator app. They are not shown again.')}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code} className="rounded bg-muted p-2 text-center font-mono text-sm">
            {code}
          </li>
        ))}
      </ul>
      <Button variant="outline" className="w-full" onClick={copyAll}>
        <Copy className="h-4 w-4 mr-2" />
        {t('Copy all codes')}
      </Button>
    </div>
  );
}
