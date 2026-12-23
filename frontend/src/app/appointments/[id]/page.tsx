'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { appointmentsApi, consultantsApi } from '@/lib/api';
import type { Appointment, AvailabilitySlot, PaymentGateway } from '@/lib/api/types';
import { paymentsApi } from '@/lib/api';
import { openRazorpay } from '@/lib/razorpay';
import { useAuth } from '@/components/providers/auth-provider';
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
  ArrowLeft,
  CreditCard,
  FileText,
  MessageSquare,
  XCircle,
  CheckCircle,
  AlertCircle,
  Shield,
  DollarSign,
  MapPin,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { endOfDay, format } from 'date-fns';
import Link from 'next/link';
import { toast } from '@/components/ui/use-toast';
import { openVideoRoom } from '@/lib/open-video-room';
import { refundIfCancelled } from '@/lib/refund';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { SiteFooter } from '@/components/layout/site-footer';

const GATEWAY_LABELS: Record<PaymentGateway, string> = {
  STRIPE: 'Card (Stripe)',
  RAZORPAY: 'UPI, card or net banking (Razorpay)',
  PAYPAL: 'PayPal',
};

export default function AppointmentDetail() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const appointmentId = params.id as string;

  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [showRescheduleDialog, setShowRescheduleDialog] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [openSlots, setOpenSlots] = useState<AvailabilitySlot[] | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [paying, setPaying] = useState(false);
  const [gateways, setGateways] = useState<PaymentGateway[] | null>(null);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState<PaymentGateway | null>(null);
  const [showReviewDialog, setShowReviewDialog] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    fetchAppointment();

    // Back from Stripe or PayPal.
    const query = new URLSearchParams(window.location.search);
    const paymentId = query.get('payment');
    if (!paymentId) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (query.has('cancelled')) {
      toast({ title: 'Payment cancelled', description: 'You have not been charged. You can try again until the booking expires.' });
    } else {
      checkPayment(paymentId);
    }
  }, [appointmentId]);

  const fetchAppointment = async () => {
    try {
      const data = await appointmentsApi.findById(appointmentId);
      setAppointment(data);
    } catch (error) {
      console.error('Failed to fetch appointment:', error);
      toast({
        title: 'Error',
        description: 'Failed to load appointment details',
        variant: 'destructive',
      });
      router.push('/appointments');
    } finally {
      setIsLoading(false);
    }
  };

  const refundDue = appointment && refundIfCancelled(appointment);

  const handleCancel = async () => {
    if (!cancelReason.trim()) return;
    try {
      setCancelling(true);
      const { refund } = await appointmentsApi.cancel(appointmentId, cancelReason, true);
      toast({
        title: 'Appointment cancelled',
        description:
          refund === 'REFUNDED'
            ? 'Your payment has been refunded. It can take a few days to appear in your account.'
            : refund === 'PROCESSING'
              ? 'Your refund is on its way. We will notify you when it is done.'
              : appointment?.paymentStatus === 'SUCCEEDED'
                ? 'It was too late for a refund under the cancellation policy.'
                : undefined,
      });
      setShowCancelDialog(false);
      setCancelReason('');
      router.push('/appointments');
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: 'Error',
        description: err.data?.message || 'Failed to cancel appointment',
        variant: 'destructive',
      });
    } finally {
      setCancelling(false);
    }
  };

  // Only times the consultant has open can be booked, so offer exactly those.
  const loadSlots = async (date: string) => {
    setNewDate(date);
    setNewTime('');
    setOpenSlots(null);
    if (!date || !appointment) return;
    const dayStart = new Date(`${date}T00:00:00`);
    try {
      const { slots } = await consultantsApi.getAvailability(
        appointment.consultantId,
        dayStart.toISOString(),
        endOfDay(dayStart).toISOString(),
      );
      setOpenSlots(slots.filter((slot) => slot.available));
    } catch {
      toast({ title: 'Error', description: 'Failed to load available times', variant: 'destructive' });
    }
  };

  const handleReschedule = async () => {
    if (!newDate || !newTime || !rescheduleReason.trim()) return;
    try {
      setRescheduling(true);
      await appointmentsApi.reschedule(appointmentId, newTime, Intl.DateTimeFormat().resolvedOptions().timeZone, rescheduleReason);
      toast({
        title: 'Success',
        description: 'Appointment rescheduled successfully',
      });
      setShowRescheduleDialog(false);
      setNewDate('');
      setNewTime('');
      setRescheduleReason('');
      fetchAppointment();
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: 'Error',
        description: err.data?.message || 'Failed to reschedule appointment',
        variant: 'destructive',
      });
    } finally {
      setRescheduling(false);
    }
  };

  const openPaymentDialog = async () => {
    setShowPaymentDialog(true);
    if (gateways) return;
    try {
      const available = await paymentsApi.gateways();
      setGateways(available);
      setSelectedGateway(available[0] ?? null);
    } catch {
      setShowPaymentDialog(false);
      toast({ title: 'Error', description: 'Payment methods could not be loaded. Please try again.', variant: 'destructive' });
    }
  };

  const handlePayment = async () => {
    if (!selectedGateway || !appointment) return;
    setPaying(true);
    try {
      const checkout = await paymentsApi.createCheckout(appointmentId, selectedGateway);
      if (checkout.redirectUrl) {
        // Leaves the site; the gateway brings the customer back to this page.
        window.location.assign(checkout.redirectUrl);
        return;
      }
      setShowPaymentDialog(false);
      const paid = await openRazorpay(checkout.razorpay!, {
        description: `Consultation with ${appointment.consultant.displayName}`,
        email: user?.email,
      });
      if (paid) await checkPayment(checkout.paymentId);
    } catch (error: unknown) {
      toast({
        title: 'Payment not started',
        description: error instanceof Error ? error.message : 'Please try again.',
        variant: 'destructive',
      });
      // It may turn out to be paid already, for example in another tab.
      fetchAppointment();
    }
    setPaying(false);
  };

  /** Shows what the gateway says, never what the browser believes. */
  const checkPayment = async (paymentId: string) => {
    setPaying(true);
    try {
      let result = await paymentsApi.confirm(paymentId);
      for (let attempt = 0; attempt < 4 && result.status === 'PENDING'; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        result = await paymentsApi.confirm(paymentId);
      }
      if (result.status === 'SUCCEEDED') {
        toast({ title: 'Payment received', description: 'Your appointment is confirmed.' });
      } else if (result.status === 'REFUNDED') {
        toast({ title: 'Payment refunded', description: 'This payment was not needed, so we sent the money back.' });
      } else if (result.status === 'FAILED') {
        toast({ title: 'Payment failed', description: result.failureReason ?? 'You have not been charged.', variant: 'destructive' });
      } else {
        toast({ title: 'Payment is being processed', description: 'We will notify you as soon as it is confirmed.' });
      }
    } catch (error: unknown) {
      toast({
        title: 'We could not check your payment yet',
        description: error instanceof Error ? error.message : 'Please reload this page in a minute.',
        variant: 'destructive',
      });
    } finally {
      setPaying(false);
      fetchAppointment();
    }
  };

  const handleReview = async () => {
    if (!appointment || reviewRating < 1 || reviewRating > 5) return;
    try {
      setSubmittingReview(true);
      await consultantsApi.createReview(appointment.consultantId, {
        appointmentId,
        rating: reviewRating,
        title: reviewTitle.trim() || undefined,
        comment: reviewComment.trim() || undefined,
      });
      toast({ title: 'Success', description: 'Review submitted. Thank you!' });
      setShowReviewDialog(false);
      setReviewRating(5);
      setReviewTitle('');
      setReviewComment('');
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: 'Error',
        description: err.data?.message || 'Failed to submit review',
        variant: 'destructive',
      });
    } finally {
      setSubmittingReview(false);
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

  const getPaymentStatusBadge = ({ paymentStatus: status, price }: Appointment) => {
    if (price === 0) return <Badge variant="outline">Free</Badge>;
    switch (status) {
      case 'SUCCEEDED':
        return <Badge variant="success">Paid</Badge>;
      case 'PENDING':
        return <Badge variant="warning">Not Paid</Badge>;
      case 'FAILED':
        return <Badge variant="destructive">Failed</Badge>;
      case 'REFUNDED':
        return <Badge variant="destructive">Refunded</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const canCancel = appointment?.status && ['PENDING', 'CONFIRMED', 'RESCHEDULED'].includes(appointment.status);
  const canReschedule = canCancel;
  const needsPayment =
    canCancel &&
    appointment.price > 0 &&
    appointment.paymentStatus !== 'SUCCEEDED' &&
    new Date(appointment.scheduledAt) > new Date();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Appointment not found</h2>
          <Link href="/appointments">
            <Button>Back to Appointments</Button>
          </Link>
        </div>
      </div>
    );
  }

  const domainColors: Record<string, string> = {
    LEGAL: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100',
    ASTROLOGY: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-100',
    MEDICAL: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100',
    EDUCATION: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/appointments" className="flex items-center gap-2 hover:underline">
            <ArrowLeft className="h-4 w-4" />
            <span className="text-sm">Back to Appointments</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/consultants" className="hover:underline">
              Consultants
            </Link>
            <Link href="/user" className="hover:underline">
              Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold">{appointment.consultant.displayName}</h1>
                <p className="text-muted-foreground mt-1">
                  {format(new Date(appointment.scheduledAt), 'EEEE, MMMM d, yyyy')} at {format(new Date(appointment.scheduledAt), 'h:mm a')}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {getStatusBadge(appointment.status)}
                {getPaymentStatusBadge(appointment)}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <Tabs defaultValue="details" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="details">Details</TabsTrigger>
                  <TabsTrigger value="documents">Documents</TabsTrigger>
                  <TabsTrigger value="chat">AI Chat</TabsTrigger>
                </TabsList>

                <TabsContent value="details" className="mt-6 space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Appointment Details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">Date & Time</p>
                          <p className="font-medium">
                            {format(new Date(appointment.scheduledAt), 'EEEE, MMMM d, yyyy')} at {format(new Date(appointment.scheduledAt), 'h:mm a')}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">Duration</p>
                          <p className="font-medium">{appointment.durationMinutes} minutes</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">Timezone</p>
                          <p className="font-medium">{appointment.timezone}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">Price</p>
                          <p className="font-medium text-lg text-primary">{appointment.price} {appointment.currency}</p>
                        </div>
                      </div>

                      {appointment.notes && (
                        <div className="space-y-1 pt-4 border-t">
                          <p className="text-sm text-muted-foreground">Notes</p>
                          <p>{appointment.notes}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Consultant Information</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center gap-4">
                        <Avatar className="h-16 w-16">
                          <AvatarImage src={appointment.consultant.avatarUrl || undefined} alt={appointment.consultant.displayName} />
                          <AvatarFallback className="text-2xl">
                            {appointment.consultant.displayName[0]}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <h3 className="text-lg font-semibold">{appointment.consultant.displayName}</h3>
                            <Badge variant="outline" className={domainColors[appointment.consultant.domain]}>
                              {appointment.consultant.domain}
                            </Badge>
                            {appointment.consultant.verificationStatus === 'VERIFIED' && (
                              <Badge variant="success" className="flex items-center gap-1">
                                <Shield className="h-3 w-3" />
                                Verified
                              </Badge>
                            )}
                          </div>
                          <p className="text-muted-foreground mb-2">{appointment.consultant.bio || 'No description available'}</p>
                          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                            <div className="flex items-center gap-1">
                              <Star className="h-4 w-4 text-yellow-500 fill-current" />
                              <span>{appointment.consultant.ratingAvg.toFixed(1)} ({appointment.consultant.ratingCount} reviews)</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <MapPin className="h-4 w-4" />
                              <span>{appointment.consultant.timezone}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <DollarSign className="h-4 w-4" />
                              <span>{appointment.consultant.consultationFee} {appointment.consultant.currency} / {appointment.consultant.appointmentDurationMinutes} min session</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="documents" className="mt-6">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle>Documents</CardTitle>
                      <Button variant="outline" size="sm">
                        <FileText className="h-4 w-4 mr-2" />
                        Upload
                      </Button>
                    </CardHeader>
                    <CardContent className="py-12 text-center">
                      <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                      <h3 className="text-lg font-semibold mb-2">No documents yet</h3>
                      <p className="text-muted-foreground mb-4">
                        Upload relevant documents for this consultation
                      </p>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="chat" className="mt-6">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle>AI Assistant</CardTitle>
                      <Button variant="outline" size="sm">
                        <MessageSquare className="h-4 w-4 mr-2" />
                        New Chat
                      </Button>
                    </CardHeader>
                    <CardContent className="py-12 text-center">
                      <MessageSquare className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                      <h3 className="text-lg font-semibold mb-2">AI Chat coming soon</h3>
                      <p className="text-muted-foreground mb-4">
                        Get AI-powered insights for your consultation
                      </p>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {needsPayment && (
                    <Button
                      className="w-full"
                      onClick={openPaymentDialog}
                      disabled={paying}
                    >
                      <CreditCard className="h-4 w-4 mr-2" />
                      {paying ? 'Processing...' : `Pay ${appointment.price} ${appointment.currency}`}
                    </Button>
                  )}
                  {needsPayment && appointment.paymentDueAt && (
                    <p className="text-sm text-muted-foreground">
                      Pay by{' '}
                      {new Date(appointment.paymentDueAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.
                      After that, the time is released for others.
                    </p>
                  )}

                  {canReschedule && (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setShowRescheduleDialog(true)}
                      disabled={rescheduling}
                    >
                      <Calendar className="h-4 w-4 mr-2" />
                      Reschedule
                    </Button>
                  )}

                  {canCancel && (
                    <Button
                      variant="destructive"
                      className="w-full"
                      onClick={() => setShowCancelDialog(true)}
                      disabled={cancelling}
                    >
                      <XCircle className="h-4 w-4 mr-2" />
                      Cancel Appointment
                    </Button>
                  )}

                  {appointment.status === 'CONFIRMED' && !needsPayment && (
                    <Button variant="outline" className="w-full" onClick={() => openVideoRoom(appointment.id)}>
                      <MessageSquare className="h-4 w-4 mr-2" />
                      Join Video Call
                    </Button>
                  )}

                  {appointment.status === 'COMPLETED' && (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setShowReviewDialog(true)}
                    >
                      <Star className="h-4 w-4 mr-2" />
                      Leave Review
                    </Button>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Appointment Timeline</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div className="w-2 h-2 rounded-full bg-primary mt-1" />
                        <div className="w-0.5 h-12 bg-muted" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Created</p>
                        <p className="font-medium">{format(new Date(appointment.createdAt), 'MMM d, yyyy h:mm a')}</p>
                      </div>
                    </div>

                    {['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(appointment.status) && (
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-2 h-2 rounded-full bg-green-500 mt-1" />
                          <div className="w-0.5 h-12 bg-muted" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Confirmed</p>
                          <p className="font-medium">{format(new Date(appointment.updatedAt), 'MMM d, yyyy h:mm a')}</p>
                        </div>
                      </div>
                    )}

                    {appointment.status === 'COMPLETED' && (
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-2 h-2 rounded-full bg-green-500 mt-1" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Completed</p>
                          <p className="font-medium">{format(new Date(appointment.scheduledAt), 'MMM d, yyyy h:mm a')}</p>
                        </div>
                      </div>
                    )}

                    {appointment.status === 'CANCELLED' && (
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-2 h-2 rounded-full bg-destructive mt-1" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Cancelled</p>
                          <p className="font-medium">{format(new Date(appointment.updatedAt), 'MMM d, yyyy h:mm a')}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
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
              <Button variant="destructive" onClick={handleCancel} disabled={cancelling || !cancelReason.trim()}>
                {cancelling ? 'Cancelling...' : 'Cancel Appointment'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showRescheduleDialog && (
        <Dialog open={showRescheduleDialog} onOpenChange={setShowRescheduleDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Reschedule Appointment</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {refundDue === false && (
                <p className="text-sm text-muted-foreground">
                  The deadline for a refund has passed. You can still move the appointment, but you will not get your
                  money back if you cancel it later.
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="newDate">New Date</Label>
                <Input
                  id="newDate"
                  type="date"
                  value={newDate}
                  onChange={(e) => loadSlots(e.target.value)}
                  min={format(new Date(), 'yyyy-MM-dd')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newTime">New Time</Label>
                <Select value={newTime} onValueChange={setNewTime} disabled={!openSlots?.length}>
                  <SelectTrigger id="newTime">
                    <SelectValue
                      placeholder={!newDate ? 'Choose a date first' : openSlots?.length === 0 ? 'No free times that day' : 'Select a time'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {openSlots?.map((slot) => (
                      <SelectItem key={slot.start} value={slot.start}>
                        {format(new Date(slot.start), 'h:mm a')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rescheduleReason">Reason for rescheduling</Label>
                <Textarea
                  id="rescheduleReason"
                  placeholder="Please provide a reason..."
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  rows={3}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowRescheduleDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handleReschedule} disabled={rescheduling || !newDate || !newTime || !rescheduleReason.trim()}>
                {rescheduling ? 'Rescheduling...' : 'Confirm Reschedule'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showPaymentDialog && (
        <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Payment</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Amount</Label>
                <p className="text-2xl font-bold text-primary">{appointment.price} {appointment.currency}</p>
              </div>
              <div className="space-y-2">
                <Label>Payment Method</Label>
                {!gateways ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : gateways.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Online payment is not available at the moment.</p>
                ) : (
                  <Select value={selectedGateway ?? undefined} onValueChange={(v) => setSelectedGateway(v as PaymentGateway)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select payment method" />
                    </SelectTrigger>
                    <SelectContent>
                      {gateways.map((gateway) => (
                        <SelectItem key={gateway} value={gateway}>{GATEWAY_LABELS[gateway]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowPaymentDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handlePayment} disabled={paying || !selectedGateway}>
                {paying ? 'Processing...' : 'Proceed to Payment'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showReviewDialog && appointment && (
        <Dialog open={showReviewDialog} onOpenChange={setShowReviewDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Leave a Review</DialogTitle>
              <DialogDescription>
                Share your experience with {appointment.consultant?.displayName || 'the consultant'}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Rating</Label>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-1"
                      aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    >
                      <Star
                        className={`h-7 w-7 ${
                          star <= reviewRating
                            ? 'fill-yellow-400 text-yellow-400'
                            : 'text-muted-foreground'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-title">Title (optional)</Label>
                <Input
                  id="review-title"
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  maxLength={120}
                  placeholder="Sum up your experience"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-comment">Comment (optional)</Label>
                <Textarea
                  id="review-comment"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  maxLength={2000}
                  placeholder="What went well? What could be better?"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReviewDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handleReview} disabled={submittingReview}>
                {submittingReview ? 'Submitting...' : 'Submit Review'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <SiteFooter />
    </div>
  );
}