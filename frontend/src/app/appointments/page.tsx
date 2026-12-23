'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { appointmentsApi } from '@/lib/api';
import type { Appointment, PaginatedResponse, AppointmentFilters } from '@/lib/api/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Calendar,
  Clock,
  Star,
  Loader2,
  ChevronLeft,
  ChevronRight,
  XCircle,
  CheckCircle,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { format, formatDistanceToNow } from 'date-fns';
import { useRouter } from 'next/navigation';
import { toast } from '@/components/ui/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { refundIfCancelled } from '@/lib/refund';
import { SiteFooter } from '@/components/layout/site-footer';

export default function AppointmentsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [activeTab, setActiveTab] = useState<string>('upcoming');
  const [filters, setFilters] = useState<AppointmentFilters>({
    page: 1,
    limit: 10,
    status: undefined,
  });
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelDialog, setShowCancelDialog] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user) {
      fetchAppointments();
    }
  }, [user, activeTab, page]);

  const fetchAppointments = async () => {
    try {
      setIsLoading(true);
      const statusFilter = activeTab === 'upcoming' ? 'PENDING,CONFIRMED,RESCHEDULED,IN_PROGRESS' : 'COMPLETED,CANCELLED,NO_SHOW';
      const data = await appointmentsApi.findAll({
        ...filters,
        page,
        limit,
        status: statusFilter,
      });
      setAppointments(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Failed to fetch appointments:', error);
      toast({
        title: 'Error',
        description: 'Failed to load appointments',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = async (appointmentId: string) => {
    try {
      setCancellingId(appointmentId);
      await appointmentsApi.cancel(appointmentId, cancelReason, true);
      toast({
        title: 'Success',
        description: 'Appointment cancelled successfully',
      });
      setShowCancelDialog(false);
      setCancelReason('');
      fetchAppointments();
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: 'Error',
        description: err.data?.message || 'Failed to cancel appointment',
        variant: 'destructive',
      });
    } finally {
      setCancellingId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PENDING':
        return <Badge variant="warning">Pending</Badge>;
      case 'CONFIRMED':
        return <Badge variant="success">Confirmed</Badge>;
      case 'COMPLETED':
        return <Badge variant="default">Completed</Badge>;
      case 'CANCELLED':
        return <Badge variant="destructive">Cancelled</Badge>;
      case 'NO_SHOW':
        return <Badge variant="destructive">No Show</Badge>;
      case 'RESCHEDULED':
        return <Badge variant="warning">Rescheduled</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const toCancel = appointments.find((appointment) => appointment.id === cancellingId);
  const refundDue = toCancel ? refundIfCancelled(toCancel) : null;

  const canCancel = (status: string) => ['PENDING', 'CONFIRMED', 'RESCHEDULED'].includes(status);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return null; // Will redirect via middleware
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-semibold">
            Consultancy Platform
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/consultants" className="hover:underline">
              Consultants
            </Link>
            <Link href="/user" className="font-medium">
              Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8">
            <h1 className="text-3xl font-bold">My Appointments</h1>
            <p className="text-muted-foreground mt-2">
              Manage your upcoming and past consultations
            </p>
          </div>

          <Tabs value={activeTab} onValueChange={(tab) => {
            setActiveTab(tab);
            setPage(1);
          }} className="mb-6">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="upcoming">
                <Calendar className="mr-2 h-4 w-4" />
                Upcoming
              </TabsTrigger>
              <TabsTrigger value="past">
                <CheckCircle className="mr-2 h-4 w-4" />
                Past
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {isLoading ? (
            <div className="space-y-4">
              {[...Array(5)].map((_, i) => (
                <Card key={i} className="animate-pulse">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 bg-muted rounded-full" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-muted rounded w-1/4" />
                        <div className="h-3 bg-muted rounded w-1/2" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : appointments.length === 0 ? (
            <Card className="py-12 text-center">
              <CardContent>
                {activeTab === 'upcoming' ? (
                  <>
                    <Calendar className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">No upcoming appointments</h3>
                    <p className="text-muted-foreground mb-4">
                      Book a consultation with an expert consultant
                    </p>
                    <Link href="/consultants">
                      <Button>Browse Consultants</Button>
                    </Link>
                  </>
                ) : (
                  <>
                    <CheckCircle className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">No past appointments</h3>
                    <p className="text-muted-foreground mb-4">
                      Your completed consultations will appear here
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-4">
                {appointments.map((appointment) => (
                  <Card key={appointment.id}>
                    <CardContent className="p-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <Avatar className="h-12 w-12">
                            <AvatarImage src={appointment.consultant.avatarUrl || undefined} alt={appointment.consultant.displayName} />
                            <AvatarFallback>
                              {appointment.consultant.displayName[0]}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold">{appointment.consultant.displayName}</h3>
                              {getStatusBadge(appointment.status)}
                            </div>
                            <p className="text-sm text-muted-foreground">{appointment.consultant.domain}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <Star className="h-3 w-3 text-yellow-500 fill-current" />
                              <span className="text-sm">{appointment.consultant.ratingAvg.toFixed(1)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-4">
                          <div className="flex items-center gap-2 text-sm">
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                            <span>{format(new Date(appointment.scheduledAt), 'MMM d, yyyy h:mm a')}</span>
                          </div>
                          <div className="flex items-center gap-2 text-sm">
                            <Clock className="h-4 w-4 text-muted-foreground" />
                            <span>{appointment.durationMinutes} min</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-lg">{appointment.price} {appointment.currency}</span>
                          </div>
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={() => router.push(`/appointments/${appointment.id}`)}>
                              <ArrowRight className="h-4 w-4 mr-1" />
                              Details
                            </Button>
                            {canCancel(appointment.status) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setCancellingId(appointment.id);
                                  setShowCancelDialog(true);
                                }}
                              >
                                <XCircle className="h-4 w-4 mr-1" />
                                Cancel
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                      {appointment.notes && (
                        <Separator className="my-4" />
                      )}
                      {appointment.notes && (
                        <p className="text-sm text-muted-foreground">{appointment.notes}</p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-6">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="px-4 text-sm">
                    Page {page} of {totalPages} ({total} appointments)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {showCancelDialog && (
        <Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Cancel Appointment</DialogTitle>
              <DialogDescription>
                Are you sure you want to cancel this appointment? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {refundDue !== null && (
                <p className="text-sm text-muted-foreground">
                  {refundDue
                    ? 'You will get a full refund.'
                    : 'The deadline for a refund has passed, so you will not get your money back.'}{' '}
                  <Link href="/refunds" target="_blank" className="underline">
                    Refund policy
                  </Link>
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="cancelReason">Reason for cancellation</Label>
                <Textarea
                  id="cancelReason"
                  placeholder="Please provide a reason..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  rows={3}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCancelDialog(false)}>
                Keep Appointment
              </Button>
              <Button variant="destructive" onClick={() => handleCancel(cancellingId!)} disabled={cancellingId === null || !cancelReason.trim()}>
                Cancel Appointment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <SiteFooter />
    </div>
  );
}