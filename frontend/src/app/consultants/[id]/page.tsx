'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { consultantsApi, appointmentsApi } from '@/lib/api';
import type { AvailabilitySlot, Consultant } from '@/lib/api/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  MapPin,
  Clock,
  Award,
  Loader2,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils/cn';
import { startOfWeek, endOfDay, addDays, isSameDay } from 'date-fns';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from '@/components/ui/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { FieldBadge } from '@/components/field-badge';
import { countryProblem } from '@/components/country-select';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useFields } from '@/lib/hooks/use-fields';
import { Rating } from '@/components/rating';
import { formatDate, formatLongDateTime, formatMoney, formatTime, formatWeekday } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

/** Monday to Sunday of the week containing `date`. */
function getWeekDays(date: Date) {
  const monday = startOfWeek(date, { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export default function ConsultantProfile() {
  const t = useT();
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const consultantId = params.id as string;

  const [consultant, setConsultant] = useState<Consultant | null>(null);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotsState, setSlotsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [showBookingDialog, setShowBookingDialog] = useState(false);
  const [notes, setNotes] = useState('');
  const [answers, setAnswers] = useState<string[]>([]);
  const { find } = useFields();
  const served = useSiteSettings()?.countries ?? [];
  const [isBooking, setIsBooking] = useState(false);
  const [currentWeek, setCurrentWeek] = useState<Date>(new Date());

  useEffect(() => {
    fetchConsultant();
  }, [consultantId]);

  const weekDays = getWeekDays(currentWeek);
  const weekStart = weekDays[0].toISOString();

  useEffect(() => {
    fetchAvailability();
  }, [consultantId, weekStart]);

  const fetchConsultant = async () => {
    try {
      const data = await consultantsApi.findById(consultantId);
      setConsultant(data);
    } catch (error) {
      console.error('Failed to fetch consultant:', error);
      toast({
        title: t('Error'),
        description: t('Failed to load consultant profile'),
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Changing week quickly can return answers out of order; only the latest counts.
  const latestRequest = useRef(0);

  const fetchAvailability = async () => {
    const request = ++latestRequest.current;
    setSlotsState('loading');
    try {
      const data = await consultantsApi.getAvailability(
        consultantId,
        weekStart,
        endOfDay(weekDays[6]).toISOString(),
        Intl.DateTimeFormat().resolvedOptions().timeZone
      );
      if (request !== latestRequest.current) return;
      setSlots(data.slots);
      setSlotsState('ready');
    } catch (error) {
      if (request !== latestRequest.current) return;
      console.error('Failed to fetch availability:', error);
      setSlots([]);
      setSlotsState('error');
    }
  };

  const handleBooking = async () => {
    if (!user) {
      router.push(`/login?callbackUrl=/consultants/${consultantId}`);
      return;
    }
    if (!selectedSlot) return;

    try {
      setIsBooking(true);
      const appointment = await appointmentsApi.create({
        consultantId,
        scheduledAt: selectedSlot.start,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        notes: notes || undefined,
        answers: answers.length ? Array.from(answers, (answer) => answer ?? '') : undefined,
      });

      toast({
        title: t('Success'),
        description: appointment.paymentDueAt ? t('The time is reserved for you. Pay now to confirm it.') : t('Appointment booked successfully!'),
      });
      setShowBookingDialog(false);
      setSelectedSlot(null);
      setNotes('');
      setAnswers([]);
      router.push(`/appointments/${appointment.id}`);
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: t('Error'),
        description: t.message(err.data?.message || 'Failed to book appointment'),
        variant: 'destructive',
      });
      // Someone else may have taken the slot: show what is still free.
      setShowBookingDialog(false);
      setSelectedSlot(null);
      fetchAvailability();
    } finally {
      setIsBooking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!consultant) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">{t('Consultant not found')}</h2>
          <Button onClick={() => router.push('/consultants')}>{t('Browse Consultants')}</Button>
        </div>
      </div>
    );
  }

  const field = find(consultant.domain);
  const fromHere = user ? countryProblem(user.country, served, t) : null;
  const questions = field?.questions ?? [];
  const hasAnswered = questions.every((_, index) => answers[index]?.trim());
  const price = formatMoney(consultant.consultationFee, consultant.currency);
  const selectedDateTime = selectedSlot
    ? formatLongDateTime(selectedSlot.start)
    : t('Not selected');

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="mx-auto max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8">
            <Link href="/consultants" className="text-sm text-muted-foreground hover:underline mb-4 inline-block">
              {t('← Back to Consultants')}
            </Link>
            <div className="flex flex-col md:flex-row gap-8">
              <Avatar className="h-32 w-32 flex-shrink-0">
                <AvatarImage src={consultant.avatarUrl || undefined} alt={consultant.displayName} />
                <AvatarFallback className="text-4xl">
                  {consultant.displayName[0]}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <h1 className="text-3xl font-bold">{consultant.displayName}</h1>
                  <FieldBadge id={consultant.domain} />
                  {consultant.verificationStatus === 'VERIFIED' && (
                    <Badge variant="success" className="flex items-center gap-1">
                      <Shield className="h-3 w-3" />
                      {t('Verified')}
                    </Badge>
                  )}
                  {consultant.verificationStatus === 'PENDING' && (
                    <Badge variant="warning">{t('Pending Verification')}</Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground mb-4">
                  <Rating average={consultant.ratingAvg} count={consultant.ratingCount} />
                  <div className="flex items-center gap-1">
                    <MapPin className="h-4 w-4" />
                    <span>{consultant.timezone}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span>{t('{price} / {appointmentDurationMinutes} min session', { price, appointmentDurationMinutes: consultant.appointmentDurationMinutes })}</span>
                  </div>
                </div>
                <p className="text-muted-foreground">{consultant.bio || t('No description available')}</p>
                {field?.disclaimer && <p className="mt-4 whitespace-pre-wrap rounded-md border p-3 text-sm">{field.disclaimer}</p>}
              </div>
            </div>
          </div>

          <Tabs defaultValue="about" className="w-full">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="about">{t('About')}</TabsTrigger>
              <TabsTrigger value="schedule">{t('Schedule')}</TabsTrigger>
              <TabsTrigger value="specialties">{t('Specialties')}</TabsTrigger>
              <TabsTrigger value="reviews">{t('Reviews')}</TabsTrigger>
            </TabsList>

            <TabsContent value="about" className="mt-6">
              <div className="grid gap-6 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>{t('About')}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-muted-foreground">{consultant.bio || t('No description available')}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('Details')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-3">
                      <Clock className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <p className="text-sm text-muted-foreground">{t('Experience')}</p>
                        <p>{consultant.yearsOfExperience != null ? t('{yearsOfExperience} years', { yearsOfExperience: consultant.yearsOfExperience }) : t('Not specified')}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <MapPin className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <p className="text-sm text-muted-foreground">{t('Timezone')}</p>
                        <p>{consultant.timezone}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Award className="h-5 w-5 text-muted-foreground" />
                      <div>
                        <p className="text-sm text-muted-foreground">{t('Rating')}</p>
                        <Rating average={consultant.ratingAvg} count={consultant.ratingCount} />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="schedule" className="mt-6">
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle>{t('Available Slots')}</CardTitle>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" aria-label={t('Previous week')} disabled={weekDays[0] <= new Date()} onClick={() => setCurrentWeek(addDays(currentWeek, -7))}>
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="text-sm font-medium">
                          {formatDate(weekDays[0])} - {formatDate(weekDays[6])}
                        </span>
                        <Button variant="outline" size="sm" aria-label={t('Next week')} onClick={() => setCurrentWeek(addDays(currentWeek, 7))}>
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {slotsState === 'error' ? (
                        <div className="py-8 text-center">
                          <p className="mb-3 text-muted-foreground">{t('Could not load available times.')}</p>
                          <Button variant="outline" size="sm" onClick={fetchAvailability}>
                            {t('Try again')}
                          </Button>
                        </div>
                      ) : slotsState === 'loading' ? (
                        <div className="flex justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {slots.length === 0 && (
                            <p className="py-8 text-center text-muted-foreground">{t('No available times this week.')}</p>
                          )}
                          {weekDays.map((day) => {
                            const daySlots = slots.filter((slot) => isSameDay(new Date(slot.start), day));
                            if (daySlots.length === 0) return null;
                            return (
                              <div key={day.toISOString()}>
                                <h4 className="mb-2 text-sm font-medium">{formatWeekday(day)}</h4>
                                <div className="flex flex-wrap gap-2">
                                  {daySlots.map((slot) => (
                                    <Button
                                      key={slot.start}
                                      size="sm"
                                      variant={selectedSlot?.start === slot.start ? 'default' : 'outline'}
                                      disabled={!slot.available}
                                      aria-pressed={selectedSlot?.start === slot.start}
                                      onClick={() => setSelectedSlot(slot)}
                                    >
                                      {formatTime(slot.start)}
                                    </Button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                          <p className="text-xs text-muted-foreground">
                            {t('Times are shown in your timezone ({timeZone}).', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle>{t('Book Appointment')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>{t('Selected time')}</Label>
                      <p className="font-medium">{selectedDateTime}</p>
                    </div>
                    <div className="space-y-2">
                      <Label>{t('Duration')}</Label>
                      <p className="font-medium">{t('{appointmentDurationMinutes} minutes', { appointmentDurationMinutes: consultant.appointmentDurationMinutes })}</p>
                    </div>
                    <div className="space-y-2">
                      <Label>{t('Price')}</Label>
                      <p className="text-2xl font-bold text-primary">{price}</p>
                    </div>
                    <Button
                      className="w-full"
                      onClick={() => setShowBookingDialog(true)}
                      disabled={!selectedSlot || !user || field?.booking === false || fromHere !== null}
                    >
                      {field?.booking === false ? t('Not bookable at the moment') : user ? t('Proceed to Booking') : t('Sign in to Book')}
                    </Button>
                    {fromHere && (
                      <p className="text-center text-sm text-muted-foreground">
                        {fromHere}{' '}
                        <Link href="/settings" className="underline">
                          {t('Settings')}
                        </Link>
                      </p>
                    )}
                    {!user && (
                      <p className="text-center text-sm text-muted-foreground">
                        {t.rich('<1>Sign in</1> or <2>create an account</2> to book', [<Link href={`/login?callbackUrl=/consultants/${consultantId}`} className="underline" />, <Link href={`/register?callbackUrl=/consultants/${consultantId}`} className="underline" />])}
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="specialties" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>{t('Areas of Expertise')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {consultant.specialties.map((specialty) => (
                      <Badge key={specialty} variant="secondary">{t(specialty)}</Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="reviews" className="mt-6">
              <Card>
                <CardContent className="py-12 text-center">
                  <MessageSquare className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-semibold mb-2">{t('Reviews coming soon')}</h3>
                  <p className="text-muted-foreground">
                    {t('Consultant reviews and ratings will be displayed here')}
                  </p>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </main>

      {showBookingDialog && (
        <Dialog open={showBookingDialog} onOpenChange={setShowBookingDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t('Confirm Booking')}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>{t('Consultant')}</Label>
                <p className="font-medium">{consultant.displayName}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('Date & Time')}</Label>
                <p className="font-medium">{selectedDateTime}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('Duration')}</Label>
                <p className="font-medium">{t('{appointmentDurationMinutes} minutes', { appointmentDurationMinutes: consultant.appointmentDurationMinutes })}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('Price')}</Label>
                <p className="text-2xl font-bold text-primary">{price}</p>
              </div>
              {field?.disclaimer && <p className="whitespace-pre-wrap rounded-md border p-3 text-sm">{field.disclaimer}</p>}
              {questions.map((question, index) => (
                <div key={question} className="space-y-2">
                  <Label htmlFor={`question-${index}`}>{t(question)}</Label>
                  <Textarea
                    id={`question-${index}`}
                    rows={2}
                    maxLength={2000}
                    value={answers[index] ?? ''}
                    onChange={(e) => setAnswers(Object.assign([...answers], { [index]: e.target.value }))}
                  />
                </div>
              ))}
              <div className="space-y-2">
                <Label htmlFor="notes">{t('Notes (optional)')}</Label>
                <Textarea
                  id="notes"
                  placeholder={t('Any specific topics or questions...')}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {t.rich('Full refund if you cancel at least {hours} hours before the start, none after that. <1>Refund policy</1>', [<Link href="/refunds" target="_blank" className="underline" />], { hours: consultant.cancellationPolicyHours ?? 24 })}
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowBookingDialog(false)}>
                {t('Cancel')}
              </Button>
              <Button onClick={handleBooking} disabled={isBooking || !hasAnswered}>
                {isBooking ? t('Booking...') : t('Confirm Booking')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <SiteFooter />
    </div>
  );
}

import Link from 'next/link';