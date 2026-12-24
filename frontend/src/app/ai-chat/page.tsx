'use client';

import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';
import { ArrowLeft, Loader2, Plus, Send, Sparkles, Trash2 } from 'lucide-react';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { DataView, EmptyState, Pager } from '@/components/data-view';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/components/ui/use-toast';
import { aiApi } from '@/lib/api';
import type { AiSession } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { useFields } from '@/lib/hooks/use-fields';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { cn } from '@/lib/utils/cn';
import { errorMessage } from '@/lib/utils/format';

const PER_PAGE = 20;

export default function AIChatPage() {
  const { user } = useAuth();
  const settings = useSiteSettings();
  const { nameOf } = useFields();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AiSession | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [request, setRequest] = useState<Confirmation | null>(null);

  const query = useQuery({
    queryKey: ['ai-sessions', page],
    queryFn: () => aiApi.listSessions({ page, limit: PER_PAGE }),
    placeholderData: keepPreviousData,
    enabled: Boolean(user),
  });
  const remove = useAction((id: string) => aiApi.archiveSession(id), {
    success: 'Chat deleted',
    onSuccess: () => setOpen(null),
  });

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold sm:text-3xl">AI chat</h1>
        {settings && !settings.aiChat ? (
          <Card>
            <EmptyState title="The AI chat is not available at the moment">Please try again later.</EmptyState>
          </Card>
        ) : (
          // On a phone there is room for one of the two: the list, or the open chat.
          <div className="grid gap-4 md:h-[70vh] md:grid-cols-[18rem,minmax(0,1fr)]">
            <Card className={cn('flex min-h-0 flex-col', open && 'hidden md:flex')}>
              <div className="flex items-center justify-between border-b p-4">
                <h2 className="font-semibold">Your chats</h2>
                <Button size="sm" variant="outline" onClick={() => setIsCreating(true)}>
                  <Plus className="mr-1 h-4 w-4" />
                  New
                </Button>
              </div>
              <DataView query={query}>
                {({ items, pages }) =>
                  items.length === 0 ? (
                    <EmptyState title="No chats yet">
                      <p className="mb-4">Ask your first question.</p>
                      <Button onClick={() => setIsCreating(true)}>Start a chat</Button>
                    </EmptyState>
                  ) : (
                    <>
                      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
                        {items.map((session) => (
                          <li key={session.id}>
                            <button
                              type="button"
                              aria-current={open?.id === session.id ? 'true' : undefined}
                              onClick={() => setOpen(session)}
                              className={cn(
                                'w-full rounded-lg p-3 text-left hover:bg-accent',
                                open?.id === session.id && 'bg-accent',
                              )}
                            >
                              <span className="block truncate font-medium">{session.title || 'New chat'}</span>
                              <span className="block text-xs text-muted-foreground">
                                {nameOf(session.domain)},{' '}
                                {formatDistanceToNow(new Date(session.updatedAt), { addSuffix: true })}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      <Pager page={page} totalPages={pages} onChange={setPage} />
                    </>
                  )
                }
              </DataView>
            </Card>

            <Card className={cn('min-h-0 flex-col', open ? 'flex h-[75vh] md:h-auto' : 'hidden md:flex')}>
              {open ? (
                <Chat
                  key={open.id}
                  session={open}
                  onBack={() => setOpen(null)}
                  onAnswered={() => query.refetch()}
                  onDelete={() =>
                    setRequest({
                      title: 'Delete this chat?',
                      description: 'You will not see it here any more.',
                      confirm: 'Delete',
                      destructive: true,
                      run: () => remove.mutateAsync(open.id),
                    })
                  }
                />
              ) : (
                <div className="m-auto max-w-md p-8 text-center">
                  <Sparkles className="mx-auto mb-4 h-10 w-10" aria-hidden="true" />
                  <h2 className="text-xl font-semibold">Ask a first question</h2>
                  <p className="mb-6 mt-2 text-muted-foreground">
                    Get general information before you book a consultant. Choose a chat, or start a new one.
                  </p>
                  <Button onClick={() => setIsCreating(true)}>Start a chat</Button>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>

      {isCreating && (
        <NewChat
          onClose={() => setIsCreating(false)}
          onCreated={(session) => {
            setIsCreating(false);
            setPage(1);
            setOpen(session);
            query.refetch();
          }}
        />
      )}
      <ConfirmDialog request={request} onClose={() => setRequest(null)} />
      <SiteFooter />
    </div>
  );
}

function Chat({
  session,
  onBack,
  onAnswered,
  onDelete,
}: {
  session: AiSession;
  onBack: () => void;
  onAnswered: () => void;
  onDelete: () => void;
}) {
  const { nameOf } = useFields();
  const [draft, setDraft] = useState('');
  /** The question that is waiting for its answer. */
  const [asked, setAsked] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const query = useQuery({
    queryKey: ['ai-session', session.id],
    queryFn: () => aiApi.getSession(session.id),
  });
  const count = query.data?.messages.length;

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [count, asked]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || asked !== null) return;
    setDraft('');
    setAsked(content);
    try {
      await aiApi.sendMessage(session.id, content);
      await query.refetch();
      onAnswered();
    } catch (error: unknown) {
      setDraft(content);
      toast({ title: 'No answer', description: errorMessage(error), variant: 'destructive' });
    } finally {
      setAsked(null);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 border-b p-3">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Back to your chats" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{session.title || 'New chat'}</h2>
          <p className="text-sm text-muted-foreground">{nameOf(session.domain)}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Delete this chat" onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4" tabIndex={0} role="log" aria-label="Messages">
        <DataView query={query}>
          {({ messages }) => (
            <div className="space-y-4">
              {messages.length === 0 && !asked && (
                <p className="py-8 text-center text-muted-foreground">Write your question below.</p>
              )}
              {messages.map((message) => {
                const isMine = message.role === 'USER';
                return (
                  <div key={message.id} className={cn('flex flex-col', isMine ? 'items-end' : 'items-start')}>
                    <span className="mb-1 text-xs text-muted-foreground">
                      {isMine ? 'You' : 'AI'}, {format(new Date(message.createdAt), 'h:mm a')}
                    </span>
                    <p
                      className={cn(
                        'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm',
                        isMine ? 'bg-primary text-primary-foreground' : 'bg-muted',
                      )}
                    >
                      {message.content}
                    </p>
                  </div>
                );
              })}
              {asked && (
                <>
                  <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-primary px-4 py-2 text-sm text-primary-foreground">
                    {asked}
                  </p>
                  <p className="text-sm text-muted-foreground">The AI is writing…</p>
                </>
              )}
              <div ref={end} />
            </div>
          )}
        </DataView>
      </div>

      <div className="border-t p-3">
        <form onSubmit={send} className="flex gap-2">
          <Input
            aria-label="Your message"
            placeholder="Type a message..."
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="icon" aria-label="Send" disabled={asked !== null || !query.data || !draft.trim()}>
            {asked !== null ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          The AI can be wrong. Ask a professional before you decide something important.
        </p>
      </div>
    </>
  );
}

function NewChat({ onClose, onCreated }: { onClose: () => void; onCreated: (session: AiSession) => void }) {
  const { fields: all } = useFields();
  const fields = all.filter((field) => field.aiChat !== false);
  const [chosen, setDomain] = useState('');
  const domain = chosen || (fields.length === 1 ? fields[0].id : '');
  const [title, setTitle] = useState('');
  const create = useAction(
    async () => onCreated(await aiApi.createSession({ domain, title: title.trim() || undefined })),
  );

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-md">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(undefined);
          }}
        >
          <DialogHeader>
            <DialogTitle>New chat</DialogTitle>
            <DialogDescription>The AI answers better when it knows the field.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="chat-domain">Field</Label>
              <Select value={domain} onValueChange={(value) => setDomain(value)}>
                <SelectTrigger id="chat-domain">
                  <SelectValue placeholder="Choose a field" />
                </SelectTrigger>
                <SelectContent>
                  {fields.map(({ id, name }) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="chat-title">Title (optional)</Label>
              <Input id="chat-title" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!domain || create.isPending}>
              Start
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
