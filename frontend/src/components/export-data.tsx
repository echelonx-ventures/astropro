'use client';

import Link from 'next/link';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { authApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { saveFile } from '@/lib/utils/format';

export function ExportData() {
  const download = useAction(
    async () => {
      const content = JSON.stringify(await authApi.exportData(), null, 2);
      saveFile(content, 'application/json', `my-data-${new Date().toISOString().slice(0, 10)}.json`);
    },
    { success: 'Your data was downloaded' },
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Download your data</CardTitle>
        <CardDescription>
          One file with your profile, appointments, payments, messages, reviews and more.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          The file contains personal details, so keep it somewhere safe. Uploaded files are only listed in it: download
          them from{' '}
          <Link href="/documents" className="underline">
            Documents
          </Link>
          .
        </p>
        <Button variant="outline" className="w-full" disabled={download.isPending} onClick={() => download.mutate(undefined)}>
          <Download className="mr-2 h-4 w-4" />
          {download.isPending ? 'Preparing…' : 'Download my data'}
        </Button>
      </CardContent>
    </Card>
  );
}
