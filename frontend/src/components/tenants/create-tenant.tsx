'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tenantsApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { toSlug } from '@/lib/tenants';

export function CreateTenant({ open, onClose, below }: { open: boolean; onClose: () => void; below?: { id: string; name: string } }) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      {open && <CreateForm onClose={onClose} below={below} />}
    </Dialog>
  );
}

function CreateForm({ onClose, below }: { onClose: () => void; below?: { id: string; name: string } }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [preset, setPreset] = useState('');
  const presets = useQuery({ queryKey: ['tenant-presets'], queryFn: tenantsApi.presets });
  const [slug, setSlug] = useState<string | null>(null);
  const address = slug ?? toSlug(name);
  const create = useAction(tenantsApi.create, {
    success: 'Tenant created',
    onSuccess: ({ id }) => {
      onClose();
      router.push(`/tenants/${id}`);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate({ parentId: below?.id, name, slug: address, preset: preset || undefined });
  };
  return (
    <DialogContent className="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader>
          <DialogTitle>New tenant</DialogTitle>
          <DialogDescription>
            {below ? `It will be below "${below.name}".` : 'It will be at the top.'} It starts without any permissions, and is not live yet.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="tenant-name">Name</Label>
          <Input id="tenant-name" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="tenant-slug">Sub-domain</Label>
          <Input id="tenant-slug" required maxLength={50} value={address} onChange={(e) => setSlug(e.target.value.toLowerCase())} aria-describedby="tenant-slug-hint" />
          <p id="tenant-slug-hint" className="text-xs text-muted-foreground">Small letters, digits and hyphens</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="tenant-preset">Start with</Label>
          <select
            id="tenant-preset"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            aria-describedby="tenant-preset-hint"
          >
            <option value="">The fields of the platform</option>
            {presets.data?.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <p id="tenant-preset-hint" className="text-xs text-muted-foreground">Everything can be changed later.</p>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Back
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Please wait…' : 'Create'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
