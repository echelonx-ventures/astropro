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
  createdAt: string;
  updatedAt: string;
}

export interface Consultant {
  id: string;
  userId: string;
  displayName: string;
  bio: string | null;
  domain: 'LEGAL' | 'ASTROLOGY' | 'MEDICAL' | 'EDUCATION';
  specialties: string[];
  languages: string[];
  pricePerMinute: number;
  currency: string;
  ratingAvg: number;
  reviewCount: number;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  isAvailable: boolean;
  timezone: string;
  avatarUrl: string | null;
  user: User;
  createdAt: string;
  updatedAt: string;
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
  specialty?: string;
  available?: boolean;
  search?: string;
  sortBy?: 'ratingAvg' | 'pricePerMinute' | 'reviewCount' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

export interface AvailabilitySlot {
  start: string;
  end: string;
  isBooked: boolean;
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
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
  price: number;
  currency: string;
  notes: string | null;
  consultant: Consultant;
  user: User;
  payment: Payment | null;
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

export interface Payment {
  id: string;
  userId: string;
  appointmentId: string | null;
  amount: number;
  currency: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
  gateway: 'STRIPE' | 'RAZORPAY' | 'PAYPAL';
  gatewayPaymentId: string | null;
  gatewayResponse: Record<string, unknown> | null;
  refundedAmount: number;
  refundReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentIntentDto {
  appointmentId: string;
  gateway: 'STRIPE' | 'RAZORPAY' | 'PAYPAL';
  currency?: string;
}

export interface ConfirmPaymentDto {
  gatewayPaymentId: string;
  gateway: 'STRIPE' | 'RAZORPAY' | 'PAYPAL';
}

export interface Document {
  id: string;
  userId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  appointmentId: string | null;
  isShared: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentUploadResponse {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  appointmentId: string | null;
}

export interface PresignedUploadResponse {
  url: string;
  fields: Record<string, string>;
  storageKey: string;
  documentId: string;
}

export interface CdnDownloadUrlResponse {
  url: string;
  expiresAt: string | null;
  cdn: boolean;
}

export interface AiSession {
  id: string;
  userId: string;
  domain: 'LEGAL' | 'ASTROLOGY' | 'MEDICAL' | 'EDUCATION';
  title: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  messages: AiMessage[];
}

export interface AiMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  tokensUsed: number;
  createdAt: string;
}

export interface CreateSessionDto {
  domain: 'LEGAL' | 'ASTROLOGY' | 'MEDICAL' | 'EDUCATION';
  title?: string;
}

export interface SendMessageDto {
  content: string;
}

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  isRead: boolean;
  channels: string[];
  createdAt: string;
}

export interface NotificationFilters {
  page?: number;
  limit?: number;
  isRead?: boolean;
  type?: string;
}

export interface AdminStats {
  users: { total: number; active: number; suspended: number; deleted: number };
  consultants: { total: number; verified: number; pending: number; rejected: number };
  appointments: { total: number; confirmed: number; pending: number; cancelled: number; completed: number };
  revenue: { total: number; thisMonth: number; lastMonth: number };
}

export interface VerificationQueueItem {
  id: string;
  displayName: string;
  domain: string;
  specialties: string[];
  submittedAt: string;
  documents: string[];
}

export interface AuditLog {
  id: string;
  userId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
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
  qrCode: string;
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
  documentFrontUrl: string;
  documentBackUrl: string | null;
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

export interface KycFilters {
  page?: number;
  limit?: number;
  status?: KycStatus;
  documentType?: KycDocumentType;
  userId?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface KycStats {
  total: number;
  byStatus: Array<{ status: KycStatus; count: number }>;
  byDocumentType: Array<{ documentType: KycDocumentType; count: number }>;
}

export interface CalendarExportResponse {
  content: string;
  filename: string;
  appointmentCount: number;
}

export interface CalendarExportParams {
  fromDate?: string;
  toDate?: string;
  status?: string;
}
// ── Astrology extended engines ─────────────────────────────────────────────────

export interface WesternPlanet {
  name: string;
  longitude: number;
  sign: string;
  degreeInSign: number;
  retrograde: boolean;
  speed: number;
  house: number;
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
  date: { year: number; month: number; day: number; hour: number; minute: number };
  julianDay: number;
  houseSystem: string;
  zodiacSystem: string;
  sunSign: string;
  moonSign: string;
  ascendantSign: string;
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
  hour: BaZiPillar;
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
