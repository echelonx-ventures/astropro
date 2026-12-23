'use client';

import { useEffect, useState, useRef } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { aiApi } from '@/lib/api';
import type { AiSession, AiMessage, PaginatedResponse, CreateSessionDto, SendMessageDto } from '@/lib/api/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Loader2,
  Send,
  MessageSquare,
  Plus,
  Trash2,
  Edit2,
  ArrowLeft,
  Sparkles,
  Bot,
  User,
  X,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatDistanceToNow, format } from 'date-fns';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils/cn';
import { SiteFooter } from '@/components/layout/site-footer';

const DOMAINS = [
  { value: 'LEGAL', label: 'Legal' },
  { value: 'ASTROLOGY', label: 'Astrology' },
  { value: 'MEDICAL', label: 'Medical' },
  { value: 'EDUCATION', label: 'Education' },
] as const;

export default function AIChatPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [sessions, setSessions] = useState<AiSession[]>([]);
  const [activeSession, setActiveSession] = useState<AiSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [showNewSessionDialog, setShowNewSessionDialog] = useState(false);
  const [newSessionDomain, setNewSessionDomain] = useState('');
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  useEffect(() => {
    if (!authLoading && !user) {
      // Middleware will redirect
    }
  }, [user, authLoading]);

  useEffect(() => {
    if (user) {
      fetchSessions();
    }
  }, [user, page]);

  useEffect(() => {
    scrollToBottom();
  }, [activeSession?.messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchSessions = async () => {
    try {
      const data = await aiApi.listSessions({ page, limit: 20 });
      setSessions(data.items);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Failed to fetch sessions:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchSession = async (sessionId: string) => {
    try {
      const data = await aiApi.getSession(sessionId);
      setActiveSession(data);
    } catch (error) {
      console.error('Failed to fetch session:', error);
      toast({ title: 'Error', description: 'Failed to load chat', variant: 'destructive' });
    }
  };

  const handleNewSession = async () => {
    if (!newSessionDomain) return;
    try {
      const data = await aiApi.createSession({
        domain: newSessionDomain as 'LEGAL' | 'ASTROLOGY' | 'MEDICAL' | 'EDUCATION',
        title: newSessionTitle || undefined,
      });
      setSessions((prev) => [data, ...prev]);
      setActiveSession(data);
      setShowNewSessionDialog(false);
      setNewSessionDomain('');
      setNewSessionTitle('');
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({ title: 'Error', description: err.data?.message || 'Failed to create session', variant: 'destructive' });
    }
  };

  const handleSendMessage = async () => {
    if (!activeSession || !newMessage.trim() || sending) return;
    const content = newMessage.trim();
    setNewMessage('');
    setSending(true);

    try {
      const message = await aiApi.sendMessage(activeSession.id, { content });
      setActiveSession((prev) => prev ? {
        ...prev,
        messages: [...prev.messages, { ...message, role: 'user' as const }, { ...message, role: 'assistant' as const }]
      } : null);
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({ title: 'Error', description: err.data?.message || 'Failed to send message', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!confirm('Delete this chat session?')) return;
    try {
      await aiApi.archiveSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSession?.id === sessionId) setActiveSession(null);
      toast({ title: 'Success', description: 'Session deleted' });
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to delete session', variant: 'destructive' });
    }
  };

  const handleEditTitle = async () => {
    if (!editingSessionId || !editTitle.trim()) return;
    // In a real implementation, this would call an update session API
    setSessions((prev) => prev.map((s) => s.id === editingSessionId ? { ...s, title: editTitle } : s));
    if (activeSession?.id === editingSessionId) setActiveSession({ ...activeSession!, title: editTitle });
    setEditingSessionId(null);
    setEditTitle('');
  };

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-4">
            <a href="/user" className="flex items-center gap-2 text-sm text-muted-foreground hover:underline">
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </a>
            <span className="text-lg font-semibold">AI Assistant</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl flex-1 px-4 py-4 w-full">
        <div className="flex h-[calc(100vh-140px)] gap-4">
          {/* Sidebar */}
          <div className="w-80 flex-shrink-0 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold">Chats</h2>
              <Button size="sm" variant="outline" onClick={() => setShowNewSessionDialog(true)}>
                <Plus className="h-4 w-4 mr-1" />
                New
              </Button>
            </div>

            {isLoading ? (
              <div className="flex-1 space-y-2">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="animate-pulse p-3 bg-muted rounded-lg h-16" />
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-center p-4">
                <MessageSquare className="mx-auto h-12 w-12 text-muted-foreground mb-3" />
                <p className="text-sm text-muted-foreground">No chats yet</p>
                <Button size="sm" className="mt-2" onClick={() => setShowNewSessionDialog(true)}>
                  Start a new chat
                </Button>
              </div>
            ) : (
              <ScrollArea className="flex-1">
                <div className="space-y-2">
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      className={cn(
                        'p-3 rounded-lg cursor-pointer transition-colors',
                        activeSession?.id === session.id ? 'bg-primary/10' : 'hover:bg-accent'
                      )}
                      onClick={() => fetchSession(session.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <div className="p-1.5 bg-primary/10 rounded-lg">
                            <Sparkles className="h-4 w-4 text-primary" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium truncate">{session.title || 'Untitled Chat'}</p>
                            <p className="text-xs text-muted-foreground capitalize">{session.domain.toLowerCase()}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 opacity-0 hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => { e.stopPropagation(); setEditingSessionId(session.id); setEditTitle(session.title || ''); }}
                            className="p-1 rounded hover:bg-accent"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDeleteSession(session.id); }}
                            className="p-1 rounded hover:bg-accent text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 truncate">
                        {session.messages[0]?.content ? session.messages[0].content.slice(0, 50) + '...' : 'No messages yet'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(session.updatedAt), { addSuffix: true })}
                      </p>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-4">
                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm">Page {page} of {totalPages}</span>
                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                  <ArrowLeft className="h-4 w-4 rotate-180" />
                </Button>
              </div>
            )}
          </div>

          {/* Chat Area */}
          <div className="flex-1 flex flex-col min-w-0">
            {activeSession ? (
              <>
                <div className="flex items-center justify-between p-4 border-b">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-primary/10 rounded-lg">
                      <Sparkles className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-semibold">{activeSession.title || 'Untitled Chat'}</h2>
                      <p className="text-sm text-muted-foreground capitalize">{activeSession.domain.toLowerCase()} assistant</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="capitalize">{activeSession.domain.toLowerCase()}</Badge>
                  </div>
                </div>

                <ScrollArea className="flex-1 p-4">
                  <div className="space-y-6 max-w-3xl mx-auto w-full">
                    {activeSession.messages.map((message, index) => (
                      <div
                        key={`${message.id}-${index}`}
                        className={cn('flex gap-3', message.role === 'user' && 'flex-row-reverse')}
                      >
                        <Avatar className="h-8 w-8 flex-shrink-0">
                          <AvatarImage src={message.role === 'user' ? user.avatarUrl || undefined : undefined} />
                          <AvatarFallback>
                            {message.role === 'user' ? user.firstName[0] : 'AI'}
                          </AvatarFallback>
                        </Avatar>
                        <div className={cn('max-w-[70%]', message.role === 'user' && 'text-right')}>
                          <div className={cn(
                            'inline-block px-4 py-2 rounded-2xl text-sm',
                            message.role === 'user'
                              ? 'bg-primary text-primary-foreground rounded-tr-none'
                              : 'bg-muted rounded-tl-none'
                          )}>
                            <p className="whitespace-pre-wrap">{message.content}</p>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {format(new Date(message.createdAt), 'h:mm a')}
                          </p>
                        </div>
                      </div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                </ScrollArea>

                <div className="p-4 border-t">
                  <form onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} className="flex gap-2">
                    <Input
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      placeholder="Type a message..."
                      disabled={sending}
                      className="flex-1"
                    />
                    <Button type="submit" disabled={sending || !newMessage.trim()} size="icon">
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </Button>
                  </form>
                  <p className="text-xs text-muted-foreground text-center mt-2">
                    AI responses are for informational purposes only. Consult a professional for important decisions.
                  </p>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center p-8">
                  <div className="p-3 bg-primary/10 rounded-full w-fit mx-auto mb-6">
                    <Sparkles className="h-12 w-12 text-primary" />
                  </div>
                  <h2 className="text-2xl font-semibold mb-2">Welcome to AI Assistant</h2>
                  <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                    Start a new conversation with our AI assistants specialized in legal, astrology, medical, or education domains.
                  </p>
                  <Button onClick={() => setShowNewSessionDialog(true)} size="lg">
                    <Plus className="h-4 w-4 mr-2" />
                    Start New Chat
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {showNewSessionDialog && (
        <Dialog open={showNewSessionDialog} onOpenChange={setShowNewSessionDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>New AI Chat</DialogTitle>
              <DialogDescription>Select a domain for specialized assistance</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Domain</Label>
                <Select value={newSessionDomain} onValueChange={setNewSessionDomain}>
                  <SelectTrigger><SelectValue placeholder="Select domain" /></SelectTrigger>
                  <SelectContent>
                    {DOMAINS.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="sessionTitle">Title (optional)</Label>
                <Input id="sessionTitle" value={newSessionTitle} onChange={(e) => setNewSessionTitle(e.target.value)} placeholder="e.g., Contract Review Questions" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowNewSessionDialog(false)}>Cancel</Button>
              <Button onClick={handleNewSession} disabled={!newSessionDomain}>Create Chat</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {editingSessionId && (
        <Dialog open={!!editingSessionId} onOpenChange={(open) => { if (!open) setEditingSessionId(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Edit Chat Title</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="editTitle">Title</Label>
                <Input id="editTitle" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setEditingSessionId(null); setEditTitle(''); }}>Cancel</Button>
              <Button onClick={handleEditTitle}>Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <SiteFooter />
    </div>
  );
}