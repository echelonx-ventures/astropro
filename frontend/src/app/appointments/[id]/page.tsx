'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { appointmentsApi, consultantsApi } from '@/lib/api';
import type { Appointment } from '@/lib/api/types';
import { paymentsApi } from '@/lib/api';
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
import { format } from 'date-fns';
import Link from 'next/link';
import { toast } from '@/components/ui/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';

export default function AppointmentDetail() {
  const params = useParams();
  const router = useRouter();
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
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [paying, setPaying] = useState(false);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState<'STRIPE' | 'RAZORPAY' | 'PAYPAL'>('STRIPE');
  const [showReviewDialog, setShowReviewDialog] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    fetchAppointment();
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

  const handleCancel = async () => {
    if (!cancelReason.trim()) return;
    try {
      setCancelling(true);
      await appointmentsApi.cancel(appointmentId, cancelReason, true);
      toast({
        title: 'Success',
        description: 'Appointment cancelled successfully',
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

  const handleReschedule = async () => {
    if (!newDate || !newTime || !rescheduleReason.trim()) return;
    try {
      setRescheduling(true);
      const scheduledAt = new Date(`${newDate}T${newTime}:00`);
      await appointmentsApi.reschedule(appointmentId, scheduledAt.toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone, rescheduleReason);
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

  const handlePayment = async () => {
    try {
      setPaying(true);
      const result = await paymentsApi.createIntent({
        appointmentId,
        gateway: selectedGateway,
      });

      if (selectedGateway === 'STRIPE') {
        await handleStripePayment(result);
      } else if (selectedGateway === 'RAZORPAY') {
        await handleRazorpayPayment(result);
      } else if (selectedGateway === 'PAYPAL') {
        await handlePayPalPayment(result);
      }

      setShowPaymentDialog(false);
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: 'Error',
        description: err.data?.message || 'Failed to initiate payment',
        variant: 'destructive',
      });
    } finally {
      setPaying(false);
    }
  };

  const handleStripePayment = async (result: { clientSecret: string; paymentId: string; gateway: string }) => {
    const stripe = (window as any).Stripe;
    if (!stripe) {
      toast({ title: 'Error', description: 'Stripe not loaded. Please refresh and try again.', variant: 'destructive' });
      return;
    }

    const stripeInstance = stripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);
    const { error } = await stripeInstance.confirmCardPayment(result.clientSecret);

    if (error) {
      toast({ title: 'Payment Failed', description: error.message || 'Card payment failed', variant: 'destructive' });
      return;
    }

    // Payment succeeded, confirm on backend
    await confirmPayment(result.paymentId, { gatewayPaymentId: result.clientSecret, gateway: 'STRIPE' });
  };

  const handleRazorpayPayment = async (result: { clientSecret?: string; orderId?: string; paymentId: string; gateway: string }) => {
    const Razorpay = (window as any).Razorpay;
    if (!Razorpay) {
      toast({ title: 'Error', description: 'Razorpay not loaded. Please refresh and try again.', variant: 'destructive' });
      return;
    }
    if (!appointment) return;

    const options = {
      key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      amount: Math.round(appointment.price * 100), // Amount in paise
      currency: appointment.currency,
      name: 'Consultancy Platform',
      description: `Appointment with ${appointment.consultant.displayName}`,
      order_id: result.orderId, // Backend returns { orderId, clientSecret } for Razorpay
      handler: async (response: any) => {
        await confirmPayment(result.paymentId, { gatewayPaymentId: response.razorpay_payment_id, gateway: 'RAZORPAY' });
      },
      prefill: {
        email: appointment.user?.email,
      },
      theme: { color: '#667eea' },
    };

    const razorpayInstance = new Razorpay(options);
    razorpayInstance.on('payment.failed', (response: any) => {
      toast({ title: 'Payment Failed', description: response.error.description || 'Payment failed', variant: 'destructive' });
    });
    razorpayInstance.open();
  };

  const handlePayPalPayment = async (result: { clientSecret: string; paymentId: string; gateway: string }) => {
    // PayPal SDK creates a button, we'll open a new window for the approval URL
    const approvalUrl = result.clientSecret; // This should be the approval URL from PayPal
    const popup = window.open(approvalUrl, 'paypal', 'width=500,height=600');

    if (!popup) {
      toast({ title: 'Error', description: 'Popup blocked. Please allow popups for PayPal.', variant: 'destructive' });
      return;
    }

    // Poll for completion
    const pollInterval = setInterval(async () => {
      if (popup.closed) {
        clearInterval(pollInterval);
        try {
          // Check payment status on backend
          await confirmPayment(result.paymentId, { gatewayPaymentId: result.paymentId, gateway: 'PAYPAL' });
        } catch {
          toast({ title: 'Payment Status', description: 'Check your payment status in a moment', variant: 'default' });
        }
      }
    }, 1000);
  };

  const confirmPayment = async (paymentId: string, data: { gatewayPaymentId: string; gateway: string }) => {
    try {
      await paymentsApi.confirm(paymentId, data as any);
      toast({ title: 'Success', description: 'Payment completed successfully!' });
      fetchAppointment();
    } catch (error) {
      toast({ title: 'Error', description: 'Payment confirmation failed', variant: 'destructive' });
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
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getPaymentStatusBadge = (status: string | null) => {
    if (!status) return <Badge variant="outline">Not Paid</Badge>;
    switch (status) {
      case 'SUCCEEDED':
        return <Badge variant="success">Paid</Badge>;
      case 'PENDING':
        return <Badge variant="warning">Pending</Badge>;
      case 'FAILED':
        return <Badge variant="destructive">Failed</Badge>;
      case 'REFUNDED':
        return <Badge variant="destructive">Refunded</Badge>;
      case 'PARTIALLY_REFUNDED':
        return <Badge variant="warning">Partial Refund</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const canCancel = appointment?.status && ['PENDING', 'CONFIRMED'].includes(appointment.status);
  const canReschedule = appointment?.status && ['PENDING', 'CONFIRMED'].includes(appointment.status);
  const needsPayment = appointment?.payment?.status !== 'SUCCEEDED' && appointment?.status !== 'CANCELLED' && appointment?.status !== 'NO_SHOW';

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
                {getPaymentStatusBadge(appointment.payment?.status || null)}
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
                              <span>{appointment.consultant.ratingAvg.toFixed(1)} ({appointment.consultant.reviewCount} reviews)</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <MapPin className="h-4 w-4" />
                              <span>{appointment.consultant.timezone}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <DollarSign className="h-4 w-4" />
                              <span>{appointment.consultant.pricePerMinute} {appointment.consultant.currency}/min</span>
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
                      onClick={() => setShowPaymentDialog(true)}
                      disabled={paying}
                    >
                      <CreditCard className="h-4 w-4 mr-2" />
                      {paying ? 'Processing...' : `Pay ${appointment.price} ${appointment.currency}`}
                    </Button>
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
                    <Button variant="outline" className="w-full">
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

                    {appointment.status !== 'PENDING' && (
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
              <div className="space-y-2">
                <Label htmlFor="newDate">New Date</Label>
                <Input
                  id="newDate"
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  min={format(new Date(), 'yyyy-MM-dd')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newTime">New Time</Label>
                <Input
                  id="newTime"
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  required
                />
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
                <Select value={selectedGateway} onValueChange={(v) => setSelectedGateway(v as 'STRIPE' | 'RAZORPAY' | 'PAYPAL')}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payment method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STRIPE">Stripe (Card)</SelectItem>
                    <SelectItem value="RAZORPAY">Razorpay (UPI/Card/NetBanking)</SelectItem>
                    <SelectItem value="PAYPAL">PayPal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowPaymentDialog(false)}>
                Cancel
              </Button>
              <Button onClick={handlePayment} disabled={paying}>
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

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Consultancy Platform
      </footer>
    </div>
  );
}