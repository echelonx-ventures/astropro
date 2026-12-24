'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/lib/i18n/use-t';

export interface Confirmation {
  title: string;
  description: string;
  confirm: string;
  destructive?: boolean;
  /** Asks for a text; `required` keeps the button off until there is one. */
  text?: { label: string; required?: boolean };
  run: (text: string) => Promise<unknown>;
}

/** Asks before a step that is hard to take back. Stays open when the step fails. */
export function ConfirmDialog({ request, onClose }: { request: Confirmation | null; onClose: () => void }) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      {request && <Body key={request.title} request={request} onClose={onClose} />}
    </Dialog>
  );
}

function Body({ request, onClose }: { request: Confirmation; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const confirm = async () => {
    setIsBusy(true);
    try {
      await request.run(text.trim());
      onClose();
    } catch {
      setIsBusy(false); // useAction already showed why.
    }
  };

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
        <DialogDescription>{request.description}</DialogDescription>
      </DialogHeader>
      {request.text && (
        <div className="space-y-2">
          <Label htmlFor="confirm-text">{request.text.label}</Label>
          <Textarea id="confirm-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      )}
      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={onClose}>
          {t('Back')}
        </Button>
        <Button
          variant={request.destructive ? 'destructive' : 'default'}
          disabled={isBusy || Boolean(request.text?.required && !text.trim())}
          onClick={confirm}
        >
          {isBusy ? t('Please wait…') : request.confirm}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
