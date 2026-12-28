export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'CONSULTANT' | 'USER';
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  avatarUrl: string | null;
  timezone: string;
  locale: string;
  currency: string;
  /** Two letters; null: not known yet. */
  country: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Consultant {
  id: string;
  userId: string;
  displayName: string;
  tagline: string | null;
  bio: string | null;
  domain: string;
  specialties: string[];
  yearsOfExperience: number | null;
  /** Price of one session of `appointmentDurationMinutes`. */
  consultationFee: number;
  appointmentDurationMinutes: number;
  /** Free cancellation until this many hours before the start. Only on a single consultant, not in lists. */
  cancellationPolicyHours?: number;
  currency: string;
  ratingAvg: number;
  ratingCount: number;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  isAvailable: boolean;
  timezone: string;
  avatarUrl: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ConsultantFilters {
  page?: number;
  limit?: number;
  domain?: string;
  minRating?: number;
  maxPrice?: number;
  /** Only prices in this currency. */
  currency?: string;
  specialty?: string;
  available?: boolean;
  search?: string;
  sortBy?: 'ratingAvg' | 'price' | 'experience';
  sortOrder?: 'asc' | 'desc';
}

export interface AvailabilitySlot {
  start: string;
  end: string;
  available: boolean;
}

export interface ConsultantAvailability {
  consultantId: string;
  timezone: string;
  slots: AvailabilitySlot[];
}

export interface Appointment {
  id: string;
  userId: string;
  consultantId: string;
  scheduledAt: string;
  durationMinutes: number;
  timezone: string;
  status: 'PENDING' | 'CONFIRMED' | 'RESCHEDULED' | 'IN_PROGRESS' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
  price: number;
  currency: string;
  notes: string | null;
  consultant: Consultant;
  user: User;
  paymentStatus: PaymentStatus;
  /** Set when it was moved after the free cancellation deadline: no refund any more. */
  refundWindowClosedAt?: string | null;
  /** An unpaid booking is released after this time. Null when nothing is due. */
  paymentDueAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentFilters {
  page?: number;
  limit?: number;
  status?: string;
  domain?: string;
  fromDate?: string;
  toDate?: string;
}

export type PaymentStatus = 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED' | 'DISPUTED';

export interface Payment {
  id: string;
  userId: string;
  appointmentId: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  gateway: 'STRIPE' | 'RAZORPAY' | 'PAYPAL';
  gatewayPaymentId: string | null;
  gatewayResponse: Record<string, unknown> | null;
  refundedAmount: number;
  refundReason: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A payment as its customer sees it. Amounts arrive as decimal strings. */
export interface MyPayment {
  id: string;
  paymentReference: string;
  appointmentId: string | null;
  amount: string;
  currency: string;
  status: PaymentStatus;
  paymentGateway: string;
  refundedAmount: string;
  createdAt: string;
  appointment: {
    bookingReference: string;
    consultant: { user: { firstName: string; lastName: string } };
  } | null;
}

export type PaymentGateway = 'STRIPE' | 'RAZORPAY' | 'PAYPAL';

/** Either a gateway page to go to, or the values for Razorpay's window. */
export interface Checkout {
  paymentId: string;
  gateway: PaymentGateway;
  redirectUrl?: string;
  razorpay?: { keyId: string; orderId: string; amount: number; currency: string };
}

export interface PaymentResult {
  id: string;
  appointmentId: string | null;
  status: PaymentStatus;
  failureReason: string | null;
}

export interface Document {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  isOwner: boolean;
  ownerName: string;
  canDownload: boolean;
  /** Only filled in for the owner. */
  sharedWith: Array<{ id: string; name: string }>;
}

/** Someone the user has an appointment with. */
export interface DocumentContact {
  id: string;
  firstName: string;
  lastName: string;
}

export interface AiSession {
  id: string;
  domain: string;
  /** Taken from the first question when none was given. */
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  createdAt: string;
}

export interface CreateSessionDto {
  domain: string;
  title?: string;
}

export interface SendMessageDto {
  content: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

type Counts = Record<string, number> & { total: number };

/** A status that nothing is in yet has no key. */
export interface AdminOverview {
  users: Counts;
  consultants: Counts;
  appointments: Counts & { today: number };
  payments: Counts & { refundsOwed: number };
  payouts: Counts;
  pendingDocuments: number;
  revenue: Array<{
    currency: string;
    total: number;
    platformFees: number;
    consultantEarnings: number;
    thisMonth: number;
    lastMonth: number;
  }>;
}

export interface PendingConsultant {
  id: string;
  userId: string;
  domain: ConsultantDomain;
  tagline: string | null;
  bio: string | null;
  yearsOfExperience: number | null;
  licenseNumber: string | null;
  consultationFee: number;
  currency: string;
  appointmentDurationMinutes: number;
  specialties: string[];
  updatedAt: string;
  user: { email: string; firstName: string; lastName: string };
  documents: Array<{ id: string; documentType: KycDocumentType; status: KycStatus }>;
}

export interface AuditLog {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  user: { email: string; firstName: string; lastName: string } | null;
}

export interface AdminUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: User['role'];
  status: User['status'];
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  consultant: { id: string; domain: ConsultantDomain; verificationStatus: Consultant['verificationStatus'] } | null;
}

export interface AdminPayment {
  id: string;
  paymentReference: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentGateway: PaymentGateway;
  refundReason: string | null;
  createdAt: string;
  user: { email: string; firstName: string; lastName: string };
  appointment: { id: string; bookingReference: string; scheduledAt: string } | null;
}

export type PayoutStatus = 'REQUESTED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface Payout {
  id: string;
  payoutReference: string;
  amount: number;
  currency: string;
  status: PayoutStatus;
  /** Lists carry a masked account number. */
  bankDetails: { bankName: string; accountNumber: string };
  failureReason: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface AdminPayout extends Payout {
  consultant: { id: string; user: { email: string; firstName: string; lastName: string } };
}

export interface AdminPayoutDetails extends Omit<AdminPayout, 'bankDetails'> {
  bankDetails: BankDetails;
  balance: Balance | null;
}

export interface BankDetails {
  accountName: string;
  accountNumber: string;
  bankName: string;
  /** IFSC, SWIFT/BIC, routing number or sort code. */
  bankCode: string;
}

export interface Balance {
  currency: string;
  earned: number;
  upcoming: number;
  paidOut: number;
  inPayout: number;
  available: number;
}

/** The code of a field; useFields() knows its name. */
export type ConsultantDomain = string;

export interface AvailabilityWindow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isAvailable?: boolean;
}

export interface AvailabilityException {
  date: string;
  isAvailable: boolean;
  reason?: string;
}

export interface ApplicationInput {
  domain: ConsultantDomain;
  tagline?: string;
  bio: string;
  yearsOfExperience: number;
  licenseNumber?: string;
  specialties: string[];
  consultationFee: number;
  currency: string;
  appointmentDurationMinutes: number;
  availability: AvailabilityWindow[];
  timezone: string;
}

export interface IdentityDocument {
  id: string;
  documentType: KycDocumentType;
  status: KycStatus;
  reviewNotes: string | null;
  createdAt: string;
}

export interface Application {
  verificationStatus: Consultant['verificationStatus'];
  rejectionReason: string | null;
  domain: ConsultantDomain;
  tagline: string | null;
  bio: string | null;
  yearsOfExperience: number | null;
  licenseNumber: string | null;
  consultationFee: string;
  currency: string;
  appointmentDurationMinutes: number;
  specialties: string[];
  documents: IdentityDocument[];
}

export interface Review {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  createdAt: string;
  response: string | null;
  respondedAt: string | null;
  user: { firstName: string; lastName: string; avatarUrl: string | null };
}

export interface ConsultantDashboard {
  consultant: {
    id: string;
    verificationStatus: Consultant['verificationStatus'];
    isAvailable: boolean;
    ratingAvg: number;
    ratingCount: number;
    totalConsultations: number;
  };
  appointments: {
    upcoming: number;
    total: number;
    completed: number;
    thisMonth: number;
    lastMonth: number;
    pending: number;
  };
  earnings: { total: number; thisMonth: number; lastMonth: number; currency: string; balances: Balance[] };
  recentReviews: Review[];
}

export interface ConsultantAppointment {
  id: string;
  bookingReference: string;
  scheduledAt: string;
  durationMinutes: number;
  status: Appointment['status'];
  meetingUrl: string | null;
  amountCharged: number;
  currency: string;
  user: { id: string; firstName: string; lastName: string; email: string; avatarUrl: string | null; timezone: string };
  payment: { id: string; status: PaymentStatus; amount: number; consultantEarning: number; currency: string } | null;
}

export interface ConsultantAppointmentDetails extends ConsultantAppointment {
  endsAt: string;
  notes: string | null;
  consultantNotes: string | null;
  cancellationReason: string | null;
  review: { rating: number; title: string | null; comment: string | null; response: string | null } | null;
}

export interface Earning {
  id: string;
  amount: number;
  platformFee: number;
  consultantEarning: number;
  currency: string;
  status: PaymentStatus;
  paidAt: string | null;
  appointment: {
    id: string;
    bookingReference: string;
    scheduledAt: string;
    status: Appointment['status'];
    user: { firstName: string; lastName: string };
  };
}

export interface LoginResponse {
  user: User;
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  requiresTwoFactor?: boolean;
}

export interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  timezone?: string;
  locale?: string;
  currency?: string;
  consentTerms: boolean;
  consentPrivacy: boolean;
}

export interface ForgotPasswordDto {
  email: string;
}

export interface ResetPasswordDto {
  token: string;
  password: string;
}

export interface TwoFactorSetupResponse {
  secret: string;
  /** otpauth:// link, which opens an authenticator app on a phone. */
  otpauthUrl: string;
  backupCodes: string[];
}

export interface VerifyTwoFactorDto {
  code: string;
}

export type KycStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type KycDocumentType = 'PASSPORT' | 'DRIVING_LICENSE' | 'NATIONAL_ID' | 'PROFESSIONAL_LICENSE';

export interface KycRecord {
  id: string;
  userId: string;
  documentType: KycDocumentType;
  documentNumber: string;
  status: KycStatus;
  reviewedBy: string | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: 'SUPER_ADMIN' | 'ADMIN' | 'CONSULTANT' | 'USER';
    status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
    consultant: {
      id: string;
      domain: string;
      verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
    } | null;
  };
}

export interface CalendarExportResponse {
  content: string;
  filename: string;
  appointmentCount: number;
}

// ── Astrology extended engines ─────────────────────────────────────────────────

/** The Indian birth chart, with the parts that the website shows. */
export interface NatalChart {
  birth: { utc: string; offsetMinutes: number; isTimeKnown: boolean; isAmbiguous: boolean };
  /** Null if the time of birth is unknown */
  ascendantSign: string | null;
  ascendant: number | null;
  moonSign: string;
  isMoonSignUncertain: boolean;
  isMoonNakshatraUncertain: boolean;
  moonNakshatra: string;
  moonPada: number;
  planets: { name: string; sign: string; degreeInSign: number; house: number; retrograde: boolean; nakshatra: string; pada: number }[];
  vimshottariDasha: {
    periods: { mahadasha: string; antardasha: string; startDate: string; endDate: string }[];
    currentMahadasha: string | null;
    currentAntardasha: string | null;
    currentPeriodEnd: string | null;
  } | null;
}

export interface WesternPlanet {
  name: string;
  longitude: number;
  sign: string;
  degreeInSign: number;
  retrograde: boolean;
  speed: number;
  house: number | null;
}

export interface WesternHouse {
  houseNumber: number;
  cusp: number;
  sign: string;
  degreeInSign: number;
}

export interface WesternAspect {
  planet1: string;
  planet2: string;
  type: 'conjunction' | 'sextile' | 'square' | 'trine' | 'opposition';
  angle: number;
  angleDiff: number;
  maxOrb: number;
  applying: boolean;
  separating: boolean;
}

export interface WesternChart {
  date: { year: number; month: number; day: number; hour: number | null; minute: number | null };
  julianDay: number;
  houseSystem: string;
  zodiacSystem: string;
  sunSign: string;
  moonSign: string;
  ascendantSign: string | null;
  planets: WesternPlanet[];
  houses: WesternHouse[];
  aspects: WesternAspect[];
}

export interface BaZiPillar {
  stemIndex: number;
  branchIndex: number;
  stem: string;
  branch: string;
  element: string;
  polarity: 'Yin' | 'Yang';
  animal: string;
}

export interface BaZiChart {
  year: BaZiPillar;
  month: BaZiPillar;
  day: BaZiPillar;
  hour: BaZiPillar | null;
  dayMaster: { stem: string; element: string; polarity: 'Yin' | 'Yang' };
  elementBalance: Record<string, number>;
  zodiacAnimal: string;
}

export interface ChineseCompatibility {
  animals: [string, string];
  score: number;
  elementRelation: string;
  verdict: string;
  animalRelation: string;
}

export interface TarotCard {
  id: number;
  name: string;
  suit: 'major' | 'cup' | 'sword' | 'wand' | 'pentacle';
  rank: number;
  upright: string;
  reversed: string;
}

export interface TarotDrawnCard {
  card: TarotCard;
  position: string;
  orientation: 'upright' | 'reversed';
  index: number;
}

export interface TarotReading {
  spread: string;
  seed: string;
  deck: string;
  question?: string;
  cards: TarotDrawnCard[];
  synthesis: string;
}

export interface TarotDeck {
  deck: string;
  cards: TarotCard[];
}

export interface PhysiognomyReading {
  faceShape: string;
  traitScores: Record<string, number>;
  summary: string;
  strengths: string[];
  cautions: string[];
  school: string;
}

export interface PalmistryReading {
  handShape: string;
  traitScores: Record<string, number>;
  summary: string;
  strengths: string[];
  cautions: string[];
  school: string;
}

export interface AstrologyConfig {
  version: number;
  settings: Record<string, unknown>;
}

/** An entry of a setting that is a list, such as a field or a menu entry. */
export type Item = Record<string, string | boolean | number | string[]>;
export type SettingValue = string | number | boolean | Item[] | null;

export interface Column {
  key: string;
  label: string;
  hint?: string;
  type: 'text' | 'long' | 'lines' | 'choice' | 'boolean' | 'color' | 'image' | 'link' | 'code' | 'slug' | 'number' | 'currency' | 'language' | 'countries' | 'field';
  max?: number;
  isRequired?: boolean;
  options?: string[];
  /** How to call the options, where they are only codes. */
  optionNames?: string[];
  default?: string | boolean;
}

export interface Setting {
  key: string;
  label: string;
  hint?: string;
  type: 'text' | 'long' | 'email' | 'secret' | 'number' | 'boolean' | 'choice' | 'color' | 'image' | 'list';
  columns?: Column[];
  itemName?: string;
  min?: number;
  max?: number;
  decimals?: boolean;
  options?: string[];
  /** Always null for a secret. */
  value: SettingValue;
  isSet: boolean;
  /** Saved on the settings page, so it can be removed there. */
  isSaved: boolean;
  isUnreadable: boolean;
}

export interface SettingGroup {
  id: string;
  title: string;
  description: string;
  /** Has to be entered at the service. */
  address?: { label: string; urls: string[] };
  canTest?: boolean;
  area?: 'brand' | 'pages' | 'fields' | 'currencies' | 'languages' | 'messages' | 'ai' | 'signin' | 'legal' | 'rules';
  presets?: Array<{ name: string; values: Record<string, SettingValue> }>;
  settings: Setting[];
}
