'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { authApi } from '@/lib/api';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Calendar,
  CreditCard,
  FileText,
  MessageSquare,
  Settings,
  LogOut,
  User,
  Star,
  Clock,
  AlertCircle,
  CheckCircle,
  XCircle,
  Loader2,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { toast } from '@/components/ui/use-toast';

interface DashboardData {
  appointments: {
    upcoming: Appointment[];
    past: Appointment[];
  };
  payments: Payment[];
  documents: Document[];
}

interface Appointment {
  id: string;
  scheduledAt: string;
  durationMinutes: number;
  timezone: string;
  status: string;
  price: number;
  currency: string;
  notes: string | null;
  consultant: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    domain: string;
    specialties: string[];
    ratingAvg: number;
  };
}

interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  gateway: string;
  createdAt: string;
  appointmentId: string | null;
}

interface Document {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  appointmentId: string | null;
}

export default function UserDashboard() {
  const { user, isLoading: authLoading, logout, refreshUser } = useAuth();
  const router = useRouter();
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'appointments' | 'payments' | 'documents' | 'settings'>('appointments');

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user) {
      fetchDashboardData();
    }
  }, [user]);

  const fetchDashboardData = async () => {
    try {
      setIsLoading(true);
      const [appointmentsRes, paymentsRes, documentsRes] = await Promise.all([
        authApi.refreshUser().then(() => fetch('/api/user/appointments').then(r => r.json())),
        fetch('/api/user/payments').then(r => r.json()),
        fetch('/api/user/documents').then(r => r.json()),
      ]);

      // Since we don't have these API routes yet, we'll mock the data structure
      // In a real implementation, these would call the actual API endpoints
      setDashboardData({
        appointments: { upcoming: [], past: [] },
        payments: [],
        documents: [],
      });
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
      toast({
        title: 'Error',
        description: 'Failed to load dashboard data',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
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

  const getPaymentStatusBadge = (status: string) => {
    switch (status) {
      case 'SUCCEEDED':
        return <Badge variant="success">Succeeded</Badge>;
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

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-lg font-semibold">
              Consultancy Platform
            </Link>
            <nav className="hidden md:flex items-center gap-6 text-sm">
              <Link href="/consultants" className="hover:underline">
                Consultants
              </Link>
              <Link href="/user" className="font-medium">
                Dashboard
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <Avatar className="h-8 w-8">
              <AvatarImage src={user.avatarUrl || undefined} alt={user.firstName} />
              <AvatarFallback>
                {user.firstName[0]}{user.lastName[0]}
              </AvatarFallback>
            </Avatar>
            <div className="hidden sm:block text-right">
              <p className="text-sm font-medium">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-xs text-muted-foreground capitalize">{user.role.toLowerCase()}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              <span className="sr-only">Log out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
            <div>
              <h1 className="text-3xl font-bold">Welcome back, {user.firstName}!</h1>
              <p className="text-muted-foreground">
                Manage your appointments, payments, and documents
              </p>
            </div>
            <Link href="/consultants">
              <Button>
                Browse Consultants
              </Button>
            </Link>
          </div>

          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'appointments' | 'documents' | 'payments' | 'settings')}>
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="appointments">
                <Calendar className="mr-2 h-4 w-4" />
                Appointments
              </TabsTrigger>
              <TabsTrigger value="payments">
                <CreditCard className="mr-2 h-4 w-4" />
                Payments
              </TabsTrigger>
              <TabsTrigger value="documents">
                <FileText className="mr-2 h-4 w-4" />
                Documents
              </TabsTrigger>
              <TabsTrigger value="settings">
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </TabsTrigger>
              <TabsTrigger value="messages">
                <MessageSquare className="mr-2 h-4 w-4" />
                Messages
              </TabsTrigger>
            </TabsList>

            <TabsContent value="appointments" className="mt-6">
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : !dashboardData?.appointments?.upcoming?.length && !dashboardData?.appointments?.past?.length ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <Calendar className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">No appointments yet</h3>
                    <p className="text-muted-foreground mb-4">
                      Book your first consultation with an expert consultant
                    </p>
                    <Link href="/consultants">
                      <Button>Browse Consultants</Button>
                    </Link>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-6">
                  {dashboardData?.appointments?.upcoming && dashboardData.appointments.upcoming.length > 0 && (
                    <div>
                      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                        <Clock className="h-5 w-5" />
                        Upcoming Appointments
                      </h2>
                      <div className="space-y-4">
                        {dashboardData.appointments.upcoming.map((appointment) => (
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
                                    <h3 className="font-semibold">{appointment.consultant.displayName}</h3>
                                    <p className="text-sm text-muted-foreground">{appointment.consultant.domain}</p>
                                    <div className="flex items-center gap-2 mt-1">
                                      <Star className="h-3 w-3 text-yellow-500 fill-current" />
                                      <span className="text-sm">{appointment.consultant.ratingAvg.toFixed(1)}</span>
                                    </div>
                                  </div>
                                </div>
                                <div className="flex flex-col items-end gap-2">
                                  <div className="flex items-center gap-2">
                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                    <span className="text-sm">
                                      {format(new Date(appointment.scheduledAt), 'MMM d, yyyy h:mm a')}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Clock className="h-4 w-4 text-muted-foreground" />
                                    <span className="text-sm">{appointment.durationMinutes} min</span>
                                  </div>
                                  {getStatusBadge(appointment.status)}
                                </div>
                              </div>
                              <Separator className="my-4" />
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                <div className="flex items-center gap-4">
                                  <span className="font-medium">{appointment.price} {appointment.currency}</span>
                                  {appointment.notes && (
                                    <span className="text-sm text-muted-foreground">{appointment.notes}</span>
                                  )}
                                </div>
                                <div className="flex gap-2">
                                  <Button variant="outline" size="sm">View Details</Button>
                                  <Button variant="outline" size="sm" onClick={() => router.push(`/appointments/${appointment.id}`)}>
                                    Manage
                                  </Button>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>
                  )}

                  {dashboardData?.appointments?.past && dashboardData.appointments.past.length > 0 && (
                    <div>
                      <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                        <CheckCircle className="h-5 w-5" />
                        Past Appointments
                      </h2>
                      <div className="space-y-4">
                        {dashboardData.appointments.past.slice(0, 5).map((appointment) => (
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
                                    <h3 className="font-semibold">{appointment.consultant.displayName}</h3>
                                    <p className="text-sm text-muted-foreground">
                                      {format(new Date(appointment.scheduledAt), 'MMM d, yyyy')} • {appointment.durationMinutes} min
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {getStatusBadge(appointment.status)}
                                  <span className="text-sm font-medium">{appointment.price} {appointment.currency}</span>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                        {dashboardData.appointments.past.length > 5 && (
                          <Button variant="link" className="justify-self-start">
                            View all {dashboardData.appointments.past.length} past appointments
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="payments" className="mt-6">
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : dashboardData?.payments?.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <CreditCard className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">No payments yet</h3>
                    <p className="text-muted-foreground mb-4">
                      Your payment history will appear here
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  {dashboardData?.payments?.map((payment) => (
                    <Card key={payment.id}>
                      <CardContent className="p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                          <div className="flex items-center gap-4">
                            <div className="p-2 bg-muted rounded-lg">
                              <CreditCard className="h-5 w-5" />
                            </div>
                            <div>
                              <p className="font-medium">{payment.gateway} Payment</p>
                              <p className="text-sm text-muted-foreground">
                                {payment.appointmentId ? `Appointment ${payment.appointmentId.slice(0, 8)}` : 'General payment'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {format(new Date(payment.createdAt), 'MMM d, yyyy h:mm a')}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <span className="font-semibold text-lg">{payment.amount} {payment.currency}</span>
                            {getPaymentStatusBadge(payment.status)}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="documents" className="mt-6">
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : dashboardData?.documents?.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">No documents yet</h3>
                    <p className="text-muted-foreground mb-4">
                      Upload documents for your consultations
                    </p>
                    <Button>Upload Document</Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  {dashboardData?.documents?.map((document) => (
                    <Card key={document.id}>
                      <CardContent className="p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                          <div className="flex items-center gap-4">
                            <div className="p-2 bg-muted rounded-lg">
                              <FileText className="h-5 w-5" />
                            </div>
                            <div>
                              <h3 className="font-medium">{document.name}</h3>
                              <p className="text-sm text-muted-foreground">
                                {document.mimeType} • {(document.sizeBytes / 1024).toFixed(1)} KB
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {format(new Date(document.createdAt), 'MMM d, yyyy')}
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm">Download</Button>
                            <Button variant="outline" size="sm">Share</Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="settings" className="mt-6">
              <div className="space-y-6 max-w-2xl">
                <Card>
                  <CardHeader>
                    <CardTitle>Profile Settings</CardTitle>
                    <CardDescription>Manage your account information and preferences</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="firstName">First Name</Label>
                        <Input id="firstName" defaultValue={user.firstName} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="lastName">Last Name</Label>
                        <Input id="lastName" defaultValue={user.lastName} />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" type="email" defaultValue={user.email} disabled />
                      <p className="text-xs text-muted-foreground">Email cannot be changed</p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="timezone">Timezone</Label>
                      <Select defaultValue={user.timezone} name="timezone">
                        <SelectTrigger>
                          <SelectValue placeholder="Select timezone" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="UTC">UTC</SelectItem>
                          <SelectItem value="America/New_York">Eastern Time (US)</SelectItem>
                          <SelectItem value="America/Chicago">Central Time (US)</SelectItem>
                          <SelectItem value="America/Denver">Mountain Time (US)</SelectItem>
                          <SelectItem value="America/Los_Angeles">Pacific Time (US)</SelectItem>
                          <SelectItem value="Europe/London">London</SelectItem>
                          <SelectItem value="Europe/Paris">Paris</SelectItem>
                          <SelectItem value="Asia/Tokyo">Tokyo</SelectItem>
                          <SelectItem value="Asia/Kolkata">India</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="locale">Language</Label>
                      <Select defaultValue={user.locale} name="locale">
                        <SelectTrigger>
                          <SelectValue placeholder="Select language" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="es">Spanish</SelectItem>
                          <SelectItem value="fr">French</SelectItem>
                          <SelectItem value="de">German</SelectItem>
                          <SelectItem value="hi">Hindi</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="currency">Currency</Label>
                      <Select defaultValue={user.currency} name="currency">
                        <SelectTrigger>
                          <SelectValue placeholder="Select currency" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD ($)</SelectItem>
                          <SelectItem value="EUR">EUR (€)</SelectItem>
                          <SelectItem value="GBP">GBP (£)</SelectItem>
                          <SelectItem value="INR">INR (₹)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button>Save Changes</Button>
                  </CardContent>
                </Card>

                <Card className="border-destructive">
                  <CardHeader>
                    <CardTitle className="text-destructive">Danger Zone</CardTitle>
                    <CardDescription>Irreversible actions</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button variant="destructive">Request Account Deletion</Button>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  );
}

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';