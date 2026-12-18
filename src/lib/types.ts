export type NewsStatus = "draft" | "published" | "scheduled" | "archived";
export type ServiceStatus =
  | "operational"
  | "degraded"
  | "partial_outage"
  | "major_outage"
  | "maintenance"
  | "unknown";

export interface User {
  id: string;
  oidcIssuer: string;
  oidcSubject: string;
  email: string | null;
  displayName: string;
  role: "admin";
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewsPost {
  id: string;
  slug: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  coverMediaId: string | null;
  coverAlt: string;
  status: NewsStatus;
  publishedAt: string | null;
  isPinned: boolean;
  tags: string[];
  authorId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContentRevision {
  id: string;
  targetType: "news_post" | "profile";
  targetId: string;
  snapshot: Record<string, unknown>;
  editedBy: string | null;
  createdAt: string;
}

export interface ExternalArticle {
  id: string;
  provider: "qiita";
  externalId: string;
  title: string;
  url: string;
  tags: string[];
  likesCount: number;
  stocksCount: number;
  publishedAt: string;
  externalUpdatedAt: string;
  isHidden: boolean;
  isPinned: boolean;
  fetchedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncRun {
  id: string;
  provider: "qiita";
  trigger: "cron" | "manual";
  status: "success" | "failure";
  itemCount: number | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string;
}

export interface Service {
  id: string;
  slug: string;
  name: string;
  description: string;
  url: string;
  checkUrl: string;
  checkIntervalMinutes: number;
  checkTimeoutMs: number;
  expectedStatusCodes: number[];
  manualStatus: ServiceStatus | null;
  manualMessage: string;
  currentStatus: ServiceStatus;
  statusSource: "manual" | "auto";
  lastCheckedAt: string | null;
  sortOrder: number;
  isVisible: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceCheck {
  id: string;
  serviceId: string;
  ok: boolean;
  statusCode: number | null;
  responseMs: number | null;
  errorMessage: string | null;
  checkedAt: string;
}

export interface ServiceStatusEvent {
  id: string;
  serviceId: string;
  fromStatus: ServiceStatus;
  toStatus: ServiceStatus;
  source: "manual" | "auto";
  message: string;
  createdAt: string;
}

export interface Profile {
  id: 1;
  displayName: string;
  headline: string;
  bioMarkdown: string;
  avatarMediaId: string | null;
  updatedAt: string;
}

export interface SocialLink {
  id: string;
  platform: string;
  label: string;
  url: string;
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Media {
  id: string;
  storageKey: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  altText: string;
  uploadedBy: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SiteSettings {
  siteName: string;
  siteDescription: string;
  qiitaUserId: string;
  ogpMediaId: string | null;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
  createdAt: string;
}

export interface Store {
  version: 1;
  users: User[];
  newsPosts: NewsPost[];
  revisions: ContentRevision[];
  articles: ExternalArticle[];
  syncRuns: SyncRun[];
  services: Service[];
  serviceChecks: ServiceCheck[];
  serviceEvents: ServiceStatusEvent[];
  profile: Profile;
  socialLinks: SocialLink[];
  media: Media[];
  settings: SiteSettings;
  auditLogs: AuditLog[];
  slugRedirects: Record<string, string>; // old slug -> post id
}
