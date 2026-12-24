'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { appointmentsApi, consultantsApi } from '@/lib/api';
import type { Appointment, AvailabilitySlot, PaymentGateway } from '@/lib/api/types';
import { paymentsApi } from '@/lib/api';
import { openRazorpay } from '@/lib/razorpay';
import { FieldBadge } from '@/components/field-badge';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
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
  MapPin,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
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
import { SiteHeader } from '@/components/layout/site-header';
import { Rating } from '@/components/rating';
import { formatDateTime, formatLongDateTime, formatMoney, formatTime } from '@/lib/utils/format';
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';

const GATEWAY_LABELS: Record<PaymentGateway, string> = {
  STRIPE: mark('Card (Stripe)'),
  RAZORPAY: mark('UPI, card or net banking (Razorpay)'),
  PAYPAL: mark('PayPal'),
};

export default function AppointmentDetail() {
  const t = useT();
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const site = useSiteSettings();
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
      toast({ title: t('Payment cancelled'), description: t('You have not been charged. You can try again until the booking expires.') });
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
        title: t('Error'),
        description: t('Failed to load appointment details'),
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
        title: t('Appointment cancelled'),
        description:
          refund === 'REFUNDED'
            ? t('Your payment has been refunded. It can take a few days to appear in your account.')
            : refund === 'PROCESSING'
              ? t('Your refund is on its way. We will notify you when it is done.')
              : appointment?.paymentStatus === 'SUCCEEDED'
                ? t('It was too late for a refund under the cancellation policy.')
                : undefined,
      });
      setShowCancelDialog(false);
      setCancelReason('');
      router.push('/appointments');
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: t('Error'),
        description: t.message(err.data?.message || 'Failed to cancel appointment'),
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
      toast({ title: t('Error'), description: t('Failed to load available times'), variant: 'destructive' });
    }
  };

  const handleReschedule = async () => {
    if (!newDate || !newTime || !rescheduleReason.trim()) return;
    try {
      setRescheduling(true);
      await appointmentsApi.reschedule(appointmentId, newTime, Intl.DateTimeFormat().resolvedOptions().timeZone, rescheduleReason);
      toast({
        title: t('Success'),
        description: t('Appointment rescheduled successfully'),
      });
      setShowRescheduleDialog(false);
      setNewDate('');
      setNewTime('');
      setRescheduleReason('');
      fetchAppointment();
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: t('Error'),
        description: t.message(err.data?.message || 'Failed to reschedule appointment'),
        variant: 'destructive',
      });
    } finally {
      setRescheduling(false);
    }
  };

  const openPaymentDialog = async () => {
    setShowPaymentDialog(true);
    if (gateways || !appointment) return;
    try {
      const available = await paymentsApi.gateways(appointment.currency);
      setGateways(available);
      setSelectedGateway(available[0] ?? null);
    } catch {
      setShowPaymentDialog(false);
      toast({ title: t('Error'), description: t('Payment methods could not be loaded. Please try again.'), variant: 'destructive' });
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
        site: site?.name,
        description: t('Consultation with {displayName}', { displayName: appointment.consultant.displayName }),
        email: user?.email,
      });
      if (paid) await checkPayment(checkout.paymentId);
    } catch (error: unknown) {
      toast({
        title: t('Payment not started'),
        description: t.message(error instanceof Error ? error.message : 'Please try again.'),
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
        toast({ title: t('Payment received'), description: t('Your appointment is confirmed.') });
      } else if (result.status === 'REFUNDED') {
        toast({ title: t('Payment refunded'), description: t('This payment was not needed, so we sent the money back.') });
      } else if (result.status === 'FAILED') {
        toast({ title: t('Payment failed'), description: result.failureReason ?? t('You have not been charged.'), variant: 'destructive' });
      } else {
        toast({ title: t('Payment is being processed'), description: t('We will notify you as soon as it is confirmed.') });
      }
    } catch (error: unknown) {
      toast({
        title: t('We could not check your payment yet'),
        description: t.message(error instanceof Error ? error.message : 'Please reload this page in a minute.'),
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
      toast({ title: t('Success'), description: t('Review submitted. Thank you!') });
      setShowReviewDialog(false);
      setReviewRating(5);
      setReviewTitle('');
      setReviewComment('');
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: t('Error'),
        description: t.message(err.data?.message || 'Failed to submit review'),
        variant: 'destructive',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PENDING':
        return <Badge variant="warning">{t('Pending')}</Badge>;
      case 'CONFIRMED':
        return <Badge variant="success">{t('Confirmed')}</Badge>;
      case 'COMPLETED':
        return <Badge variant="default">{t('Completed')}</Badge>;
      case 'CANCELLED':
        return <Badge variant="destructive">{t('Cancelled')}</Badge>;
      case 'NO_SHOW':
        return <Badge variant="destructive">{t('No show')}</Badge>;
      case 'RESCHEDULED':
        return <Badge variant="warning">{t('Rescheduled')}</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getPaymentStatusBadge = ({ paymentStatus: status, price }: Appointment) => {
    if (price === 0) return <Badge variant="outline">{t('Free')}</Badge>;
    switch (status) {
      case 'SUCCEEDED':
        return <Badge variant="success">{t('Paid')}</Badge>;
      case 'PENDING':
        return <Badge variant="warning">{t('Not Paid')}</Badge>;
      case 'FAILED':
        return <Badge variant="destructive">{t('Failed')}</Badge>;
      case 'REFUNDED':
        return <Badge variant="destructive">{t('Refunded')}</Badge>;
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
          <h2 className="text-xl font-semibold mb-2">{t('Appointment not found')}</h2>
          <Button asChild>
            <Link href="/appointments">{t('Back to Appointments')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="mx-auto max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <Link href="/appointments" className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline">
            <ArrowLeft className="h-4 w-4" />
            {t('Back to Appointments')}
          </Link>
          <div className="mb-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold">{appointment.consultant.displayName}</h1>
                <p className="text-muted-foreground mt-1">
                  {formatLongDateTime(appointment.scheduledAt)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {getStatusBadge(appointment.status)}
                {getPaymentStatusBadge(appointment)}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2 space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('Appointment Details')}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">{t('Date & Time')}</p>
                          <p className="font-medium">
                            {formatLongDateTime(appointment.scheduledAt)}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">{t('Duration')}</p>
                          <p className="font-medium">{t('{durationMinutes} minutes', { durationMinutes: appointment.durationMinutes })}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">{t('Timezone')}</p>
                          {/* The times on this page are shown in it, wherever the booking was made. */}
                          <p className="font-medium">{t('{timezone}, as on this device', { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ') })}</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm text-muted-foreground">{t('Price')}</p>
                          <p className="font-medium text-lg text-primary">{formatMoney(appointment.price, appointment.currency)}</p>
                        </div>
                      </div>

                      {appointment.notes && (
                        <div className="space-y-1 pt-4 border-t">
                          <p className="text-sm text-muted-foreground">{t('Notes')}</p>
                          <p className="whitespace-pre-wrap">{appointment.notes}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>{t('Consultant Information')}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-start gap-4">
                        <Avatar className="h-16 w-16 flex-shrink-0">
                          <AvatarImage src={appointment.consultant.avatarUrl || undefined} alt={appointment.consultant.displayName} />
                          <AvatarFallback className="text-2xl">
                            {appointment.consultant.displayName[0]}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <h3 className="text-lg font-semibold">{appointment.consultant.displayName}</h3>
                            <FieldBadge id={appointment.consultant.domain} />
                            {appointment.consultant.verificationStatus === 'VERIFIED' && (
                              <Badge variant="success" className="flex items-center gap-1">
                                <Shield className="h-3 w-3" />
                                {t('Verified')}
                              </Badge>
                            )}
                          </div>
                          <p className="text-muted-foreground mb-2">{appointment.consultant.bio || t('No description available')}</p>
                          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                            <Rating average={appointment.consultant.ratingAvg} count={appointment.consultant.ratingCount} />
                            <div className="flex items-center gap-1">
                              <MapPin className="h-4 w-4" />
                              <span>{appointment.consultant.timezone}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <span>{t('{consultationFee} / {appointmentDurationMinutes} min session', { consultationFee: formatMoney(appointment.consultant.consultationFee, appointment.consultant.currency), appointmentDurationMinutes: appointment.consultant.appointmentDurationMinutes })}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('Documents')}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="text-muted-foreground">
                        {t('Something {displayName} should read first? Upload it, then choose Share.', { displayName: appointment.consultant.displayName })}
                      </p>
                      <Button asChild variant="outline">
                        <Link href="/documents">
                          <FileText className="h-4 w-4 mr-2" />
                          {t('Upload and share documents')}
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>{t('Actions')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {needsPayment && (
                    <Button
                      className="w-full"
                      onClick={openPaymentDialog}
                      disabled={paying}
                    >
                      <CreditCard className="h-4 w-4 mr-2" />
                      {paying ? t('Processing...') : t('Pay {price}', { price: formatMoney(appointment.price, appointment.currency) })}
                    </Button>
                  )}
                  {needsPayment && appointment.paymentDueAt && (
                    <p className="text-sm text-muted-foreground">
                      {t('Pay by {date}. After that, the time is released for others.', { date: formatDateTime(appointment.paymentDueAt) })}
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
                      {t('Reschedule')}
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
                      {t('Cancel Appointment')}
                    </Button>
                  )}

                  {appointment.status === 'CONFIRMED' && !needsPayment && (
                    <Button variant="outline" className="w-full" onClick={() => openVideoRoom(appointment.id)}>
                      <MessageSquare className="h-4 w-4 mr-2" />
                      {t('Join Video Call')}
                    </Button>
                  )}

                  {appointment.status === 'COMPLETED' && (
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setShowReviewDialog(true)}
                    >
                      <Star className="h-4 w-4 mr-2" />
                      {t('Leave Review')}
                    </Button>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('Appointment Timeline')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div className="w-2 h-2 rounded-full bg-primary mt-1" />
                        <div className="w-0.5 h-12 bg-muted" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">{t('Created')}</p>
                        <p className="font-medium">{formatDateTime(appointment.createdAt)}</p>
                      </div>
                    </div>

                    {['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(appointment.status) && (
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-2 h-2 rounded-full bg-green-500 mt-1" />
                          <div className="w-0.5 h-12 bg-muted" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">{t('Confirmed')}</p>
                          <p className="font-medium">{formatDateTime(appointment.updatedAt)}</p>
                        </div>
                      </div>
                    )}

                    {appointment.status === 'COMPLETED' && (
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-2 h-2 rounded-full bg-green-500 mt-1" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">{t('Completed')}</p>
                          <p className="font-medium">{formatDateTime(appointment.scheduledAt)}</p>
                        </div>
                      </div>
                    )}

                    {appointment.status === 'CANCELLED' && (
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-2 h-2 rounded-full bg-destructive mt-1" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">{t('Cancelled')}</p>
                          <p className="font-medium">{formatDateTime(appointment.updatedAt)}</p>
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
              <DialogTitle>{t('Cancel Appointment')}</DialogTitle>
              <DialogDescription>
                {t('Are you sure you want to cancel this appointment? This action cannot be undone.')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {refundDue !== null && (
                <p className="text-sm text-muted-foreground">
                  {refundDue
                    ? t('You will get a full refund.')
                    : t('The deadline for a refund has passed, so you will not get your money back.')}{' '}
                  <Link href="/refunds" target="_blank" className="underline">
                    {t('Refund policy')}
                  </Link>
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="cancelReason">{t('Reason for cancellation')}</Label>
                <Textarea
                  id="cancelReason"
                  placeholder={t('Please provide a reason...')}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  rows={3}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCancelDialog(false)}>
                {t('Keep Appointment')}
              </Button>
              <Button variant="destructive" onClick={handleCancel} disabled={cancelling || !cancelReason.trim()}>
                {cancelling ? t('Cancelling...') : t('Cancel Appointment')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showRescheduleDialog && (
        <Dialog open={showRescheduleDialog} onOpenChange={setShowRescheduleDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t('Reschedule Appointment')}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {refundDue === false && (
                <p className="text-sm text-muted-foreground">
                  {t('The deadline for a refund has passed. You can still move the appointment, but you will not get your money back if you cancel it later.')}
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="newDate">{t('New Date')}</Label>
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
                <Label htmlFor="newTime">{t('New Time')}</Label>
                <Select value={newTime} onValueChange={setNewTime} disabled={!openSlots?.length}>
                  <SelectTrigger id="newTime">
                    <SelectValue
                      placeholder={!newDate ? t('Choose a date first') : openSlots?.length === 0 ? t('No free times that day') : t('Select a time')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {openSlots?.map((slot) => (
                      <SelectItem key={slot.start} value={slot.start}>
                        {formatTime(slot.start)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rescheduleReason">{t('Reason for rescheduling')}</Label>
                <Textarea
                  id="rescheduleReason"
                  placeholder={t('Please provide a reason...')}
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  rows={3}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowRescheduleDialog(false)}>
                {t('Cancel')}
              </Button>
              <Button onClick={handleReschedule} disabled={rescheduling || !newDate || !newTime || !rescheduleReason.trim()}>
                {rescheduling ? t('Rescheduling...') : t('Confirm Reschedule')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showPaymentDialog && (
        <Dialog open={showPaymentDialog} onOpenChange={setShowPaymentDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t('Payment')}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>{t('Amount')}</Label>
                <p className="text-2xl font-bold text-primary">{formatMoney(appointment.price, appointment.currency)}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('Payment Method')}</Label>
                {!gateways ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : gateways.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('Online payment is not available at the moment.')}</p>
                ) : (
                  <Select value={selectedGateway ?? undefined} onValueChange={(v) => setSelectedGateway(v as PaymentGateway)}>
                    <SelectTrigger>
                      <SelectValue placeholder={t('Select payment method')} />
                    </SelectTrigger>
                    <SelectContent>
                      {gateways.map((gateway) => (
                        <SelectItem key={gateway} value={gateway}>{t(GATEWAY_LABELS[gateway])}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowPaymentDialog(false)}>
                {t('Cancel')}
              </Button>
              <Button onClick={handlePayment} disabled={paying || !selectedGateway}>
                {paying ? t('Processing...') : t('Proceed to Payment')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {showReviewDialog && appointment && (
        <Dialog open={showReviewDialog} onOpenChange={setShowReviewDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t('Leave a Review')}</DialogTitle>
              <DialogDescription>
                {t('Share your experience with {name}.', { name: appointment.consultant?.displayName || t('the consultant') })}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>{t('Rating')}</Label>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-1"
                      aria-label={t('{star} of 5 stars', { star })}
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
                <Label htmlFor="review-title">{t('Title (optional)')}</Label>
                <Input
                  id="review-title"
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  maxLength={120}
                  placeholder={t('Sum up your experience')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="review-comment">{t('Comment (optional)')}</Label>
                <Textarea
                  id="review-comment"
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  maxLength={2000}
                  placeholder={t('What went well? What could be better?')}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowReviewDialog(false)}>
                {t('Cancel')}
              </Button>
              <Button onClick={handleReview} disabled={submittingReview}>
                {submittingReview ? t('Submitting...') : t('Submit Review')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <SiteFooter />
    </div>
  );
}