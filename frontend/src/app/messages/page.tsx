'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { homePathForRole } from '@/lib/constants/roles';
import { messagingApi } from '@/lib/api';
import type { Conversation, ConversationMessage } from '@/lib/api/messaging';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Send, MessageSquare } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from '@/components/ui/use-toast';

export default function MessagesPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await messagingApi.listConversations();
        setConversations(list);
        if (list.length > 0) setSelected(list[0]);
      } catch {
        toast({
          title: 'Error',
          description: 'Failed to load conversations',
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selected) return;
    (async () => {
      try {
        setLoadingMessages(true);
        const list = await messagingApi.listMessages(selected.id);
        setMessages(list);
        await messagingApi.markRead(selected.id).catch(() => undefined);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === selected.id ? { ...c, _count: { messages: 0 } } : c,
          ),
        );
      } catch {
        toast({
          title: 'Error',
          description: 'Failed to load messages',
          variant: 'destructive',
        });
      } finally {
        setLoadingMessages(false);
      }
    })();
  }, [selected?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [messages]);

  const handleSend = async () => {
    const body = draft.trim();
    if (!body || !selected || sending) return;
    try {
      setSending(true);
      const msg = await messagingApi.sendMessage(selected.id, body);
      setMessages((prev) => [...prev, msg]);
      setDraft('');
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === selected.id
              ? { ...c, lastMessageAt: msg.createdAt }
              : c,
          )
          .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)),
      );
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: 'Error',
        description: err.data?.message || 'Failed to send message',
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  const otherPartyName = (c: Conversation): string => {
    if (c.user) return `${c.user.firstName} ${c.user.lastName}`.trim() || c.user.email;
    if (c.consultant?.user)
      return `${c.consultant.user.firstName} ${c.consultant.user.lastName}`.trim() ||
        c.consultant.user.email;
    return 'Conversation';
  };

  const initials = (c: Conversation): string => {
    const name = otherPartyName(c);
    return name
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  };

  return (
    <div className="container mx-auto py-8 px-4 max-w-5xl">
      <Link href={homePathForRole(user?.role)} className="text-sm text-muted-foreground hover:underline">
        ← Back to your dashboard
      </Link>
      <h1 className="text-2xl font-bold mt-2 mb-6">Messages</h1>
      <div className="grid grid-cols-1 md:grid-cols-[300px,1fr] gap-4 h-[70vh]">
        <Card className="overflow-hidden flex flex-col">
          <CardHeader>
            <CardTitle>Conversations</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 overflow-y-auto p-2 space-y-1">
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : conversations.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No conversations yet. Start one from a consultant&apos;s profile.
              </p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className={`w-full flex items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                    selected?.id === c.id ? 'bg-accent' : 'hover:bg-accent/50'
                  }`}
                >
                  <Avatar className="h-9 w-9">
                    <AvatarFallback>{initials(c)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{otherPartyName(c)}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {format(new Date(c.lastMessageAt), 'MMM d, h:mm a')}
                    </p>
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col overflow-hidden">
          {selected ? (
            <>
              <CardHeader className="border-b pb-3">
                <CardTitle className="text-base">{otherPartyName(selected)}</CardTitle>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col p-0">
                <ScrollArea className="flex-1 p-4">
                  {loadingMessages ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : messages.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No messages yet. Say hello!
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {messages.map((m) => (
                        <div
                          key={m.id}
                          className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${
                            m.senderId === user?.id
                              ? 'ml-auto bg-primary text-primary-foreground'
                              : 'bg-muted'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                          <p
                            className={`mt-1 text-[10px] ${
                              m.senderId === user?.id
                                ? 'text-primary-foreground/70'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {format(new Date(m.createdAt), 'MMM d, h:mm a')}
                          </p>
                        </div>
                      ))}
                      <div ref={bottomRef} />
                    </div>
                  )}
                </ScrollArea>
                <div className="border-t p-3 flex gap-2">
                  <Input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Type a message..."
                    maxLength={2000}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                  />
                  <Button onClick={handleSend} disabled={!draft.trim() || sending}>
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </CardContent>
            </>
          ) : (
            <CardContent className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <MessageSquare className="h-10 w-10 mb-2" />
              <p>Select a conversation</p>
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}