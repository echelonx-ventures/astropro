'use client';

import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { useT } from '@/lib/i18n/use-t';

export function Toaster() {
  const t = useT();
  const { toasts } = useToast();

  return (
    <ToastProvider label={t('Notification')}>
      {toasts.map(({ id, title, description, action, ...props }) => (
        <Toast key={id} {...props}>
          <div className="grid gap-1">
            {title && <ToastTitle>{title}</ToastTitle>}
            {description && <ToastDescription>{description}</ToastDescription>}
          </div>
          {action}
          <ToastClose />
        </Toast>
      ))}
      {/* {hotkey} is filled in by the viewport. */}
      <ToastViewport label={t('Notifications ({hotkey})')} />
    </ToastProvider>
  );
}