'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n/use-t';

export function ContactForm() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'editing' | 'sending' | 'sent'>('editing');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setState('sending');
    try {
      await api.post('/contact', { email, message });
      setState('sent');
    } catch (cause) {
      // What was typed stays in the form, so it can be sent again.
      const { status, message: reason } = cause as Error & { status?: number };
      setError(
        status === 429
          ? t('You have sent several messages already. Please try again in an hour, or write to us by email.')
          : status
            ? reason
            : t('Your message could not be sent. Please check your connection and try again.'),
      );
      setState('editing');
    }
  };

  if (state === 'sent') {
    return (
      <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-6 text-green-800">
        {t('Your message has been sent. We will answer at {email}.', { email })}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">{t('Your email')}</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="message">{t('Message')}</Label>
        <Textarea
          id="message"
          rows={6}
          maxLength={5000}
          required
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={state === 'sending' || !message.trim()}>
        {state === 'sending' ? t('Sending...') : t('Send')}
      </Button>
    </form>
  );
}
