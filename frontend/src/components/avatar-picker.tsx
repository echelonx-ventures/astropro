'use client';

import { useRef, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { authApi } from '@/lib/api';
import { useT } from '@/lib/i18n/use-t';

const SIZE = 512;

/**
 * The middle square of a picture, as a small JPEG. Drawing it again also drops
 * what a phone hides in a photo, such as the place where it was taken.
 */
async function toSquareJpeg(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('This file cannot be read as a picture. Try a JPEG or PNG.');
  });
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(side, SIZE);
  const context = canvas.getContext('2d')!;
  // JPEG has no transparency: without this, see-through parts turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    picture,
    (picture.width - side) / 2, (picture.height - side) / 2, side, side,
    0, 0, canvas.width, canvas.height,
  );
  picture.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be prepared'))), 'image/jpeg', 0.85),
  );
}

export function AvatarPicker() {
  const t = useT();
  const { user, refreshUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  if (!user) return null;

  const save = async (change: () => Promise<unknown>, done: string) => {
    setSaving(true);
    try {
      await change();
      await refreshUser();
      toast({ title: t('Success'), description: done });
    } catch (error: unknown) {
      toast({
        title: t('Error'),
        description: t.message(error instanceof Error ? error.message : 'Something went wrong'),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-center gap-6">
      <Avatar className="h-20 w-20">
        <AvatarImage src={user.avatarUrl || undefined} alt={user.firstName} />
        <AvatarFallback className="text-2xl">
          {user.firstName[0]}{user.lastName[0]}
        </AvatarFallback>
      </Avatar>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{t('Profile picture. Everyone can see it.')}</p>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={t('Choose a profile picture')}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ''; // So that the same file can be chosen again.
              if (file) save(async () => authApi.uploadAvatar(await toSquareJpeg(file)), t('Your picture was changed'));
            }}
          />
          <Button variant="outline" size="sm" disabled={saving} onClick={() => input.current?.click()}>
            {saving ? t('Saving...') : t('Change picture')}
          </Button>
          {user.avatarUrl && (
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => save(() => authApi.removeAvatar(), t('Your picture was removed'))}
            >
              {t('Remove')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
