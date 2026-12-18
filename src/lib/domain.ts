import { promises as fs } from "node:fs";
import path from "node:path";
import { audit, newId, nowIso, readStore, updateStore, uploadsDir } from "./store";
import type { ExternalArticle, NewsPost, Service, ServiceStatus, Store } from "./types";

export const STATUS_LABELS: Record<ServiceStatus, string> = {
  operational: "正常",
  degraded: "性能低下",
  partial_outage: "一部障害",
  major_outage: "大規模障害",
  maintenance: "メンテナンス中",
  unknown: "不明",
};

// Worst-first ordering for the overall summary (flows.md section 5).
const STATUS_SEVERITY: ServiceStatus[] = [
  "major_outage",
  "partial_outage",
  "degraded",
  "maintenance",
  "unknown",
  "operational",
];

export function overallStatus(services: Service[]): ServiceStatus {
  const visible = services.filter((s) => s.isVisible && !s.deletedAt);
  if (visible.length === 0) return "unknown";
  for (const status of STATUS_SEVERITY) {
    if (visible.some((s) => s.currentStatus === status)) return status;
  }
  return "operational";
}

export function isPublicNews(post: NewsPost, now = new Date()): boolean {
  return (
    !post.deletedAt &&
    (post.status === "published" || post.status === "scheduled") &&
    post.publishedAt !== null &&
    new Date(post.publishedAt) <= now
  );
}

export function publicNews(store: Store): NewsPost[] {
  return store.newsPosts
    .filter((p) => isPublicNews(p))
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");
    });
}

export function publicArticles(store: Store): ExternalArticle[] {
  const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
  return store.articles
    .filter((a) => !a.isHidden && new Date(a.fetchedAt).getTime() >= cutoff)
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.publishedAt.localeCompare(a.publishedAt);
    });
}

export function visibleServices(store: Store): Service[] {
  return store.services
    .filter((s) => s.isVisible && !s.deletedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(iso))
    .replaceAll("-", "/");
}

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---------------------------------------------------------------- Qiita sync

interface QiitaItem {
  id: string;
  title: string;
  url: string;
  tags: { name: string }[];
  likes_count: number;
  stocks_count: number;
  created_at: string;
  updated_at: string;
}

export async function syncQiita(trigger: "cron" | "manual"): Promise<{ ok: boolean; count: number; error?: string }> {
  const startedAt = nowIso();
  const { settings } = await readStore();
  const userId = settings.qiitaUserId.trim();
  if (!userId) {
    await updateStore((store) => {
      store.syncRuns.unshift({
        id: newId(), provider: "qiita", trigger, status: "success", itemCount: 0,
        errorMessage: "Qiita user id not configured; skipped", startedAt, finishedAt: nowIso(),
      });
    });
    return { ok: true, count: 0 };
  }
  try {
    const items: QiitaItem[] = [];
    for (let page = 1; page <= 5; page += 1) {
      const res = await fetch(
        `https://qiita.com/api/v2/users/${encodeURIComponent(userId)}/items?page=${page}&per_page=100`,
        {
          headers: {
            Accept: "application/json",
            ...(process.env.QIITA_ACCESS_TOKEN
              ? { Authorization: `Bearer ${process.env.QIITA_ACCESS_TOKEN}` }
              : {}),
          },
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        },
      );
      if (!res.ok) throw new Error(`Qiita API responded ${res.status}`);
      const batch = (await res.json()) as QiitaItem[];
      items.push(...batch);
      if (batch.length < 100) break;
    }
    const fetchedAt = nowIso();
    await updateStore((store) => {
      for (const item of items) {
        const existing = store.articles.find((a) => a.provider === "qiita" && a.externalId === item.id);
        const fields = {
          title: item.title,
          url: item.url,
          tags: (item.tags ?? []).map((t) => t.name),
          likesCount: item.likes_count ?? 0,
          stocksCount: item.stocks_count ?? 0,
          publishedAt: item.created_at,
          externalUpdatedAt: item.updated_at,
          fetchedAt,
          updatedAt: fetchedAt,
        };
        if (existing) Object.assign(existing, fields); // isHidden/isPinned preserved
        else {
          store.articles.push({
            id: newId(), provider: "qiita", externalId: item.id,
            isHidden: false, isPinned: false, createdAt: fetchedAt, ...fields,
          });
        }
      }
      store.syncRuns.unshift({
        id: newId(), provider: "qiita", trigger, status: "success", itemCount: items.length,
        errorMessage: null, startedAt, finishedAt: nowIso(),
      });
      store.syncRuns.length = Math.min(store.syncRuns.length, 200);
      audit(store, null, `cron:qiita-sync`, "articles.sync", "external_articles", userId, `${items.length} items`);
    });
    return { ok: true, count: items.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateStore((store) => {
      store.syncRuns.unshift({
        id: newId(), provider: "qiita", trigger, status: "failure", itemCount: null,
        errorMessage: message.slice(0, 500), startedAt, finishedAt: nowIso(),
      });
    });
    return { ok: false, count: 0, error: message };
  }
}

// ------------------------------------------------------------ health checks

function applyStatus(store: Store, service: Service, next: ServiceStatus, source: "manual" | "auto", message: string): void {
  if (service.currentStatus !== next) {
    store.serviceEvents.unshift({
      id: newId(), serviceId: service.id, fromStatus: service.currentStatus, toStatus: next,
      source, message, createdAt: nowIso(),
    });
    service.currentStatus = next;
  }
  service.statusSource = source;
  service.updatedAt = nowIso();
}

export function recomputeServiceStatus(store: Store, service: Service): void {
  if (service.manualStatus) {
    applyStatus(store, service, service.manualStatus, "manual", service.manualMessage);
    return;
  }
  const checks = store.serviceChecks
    .filter((c) => c.serviceId === service.id)
    .sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
  if (checks.length === 0) {
    applyStatus(store, service, "unknown", "auto", "");
    return;
  }
  if (checks[0].ok) {
    applyStatus(store, service, "operational", "auto", "");
    return;
  }
  let failures = 0;
  for (const c of checks) {
    if (c.ok) break;
    failures += 1;
  }
  applyStatus(store, service, failures >= 3 ? "major_outage" : "degraded", "auto", "");
}

export async function checkService(serviceId: string): Promise<boolean> {
  const store = await readStore();
  const service = store.services.find((s) => s.id === serviceId && !s.deletedAt);
  if (!service || !service.checkUrl) return false;
  const started = Date.now();
  let ok = false;
  let statusCode: number | null = null;
  let errorMessage: string | null = null;
  try {
    const res = await fetch(service.checkUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(Math.min(Math.max(service.checkTimeoutMs, 500), 30_000)),
      cache: "no-store",
      headers: { "User-Agent": "reeldev.jp health-check" },
    });
    statusCode = res.status;
    ok = service.expectedStatusCodes.includes(res.status);
    await res.body?.cancel().catch(() => undefined);
  } catch (err) {
    errorMessage = (err instanceof Error ? err.message : String(err)).slice(0, 300);
  }
  const checkedAt = nowIso();
  await updateStore((s) => {
    const svc = s.services.find((x) => x.id === serviceId);
    if (!svc) return;
    s.serviceChecks.unshift({
      id: newId(), serviceId, ok, statusCode,
      responseMs: Date.now() - started, errorMessage, checkedAt,
    });
    if (s.serviceChecks.length > 5000) s.serviceChecks.length = 5000;
    svc.lastCheckedAt = checkedAt;
    recomputeServiceStatus(s, svc);
  });
  return ok;
}

export async function runDueHealthChecks(): Promise<{ checked: number }> {
  const store = await readStore();
  const now = Date.now();
  const due = store.services.filter(
    (s) =>
      !s.deletedAt &&
      s.checkUrl &&
      (!s.lastCheckedAt || now - new Date(s.lastCheckedAt).getTime() >= s.checkIntervalMinutes * 60_000),
  );
  for (const service of due) await checkService(service.id);
  return { checked: due.length };
}

// -------------------------------------------------------------------- media

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: "image/png", ext: "png" };
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("ascii"))) return { mime: "image/gif", ext: "gif" };
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  const head = buf.subarray(0, 1024).toString("utf8").trimStart().toLowerCase();
  if ((head.startsWith("<svg") || head.startsWith("<?xml")) && head.includes("<svg")) return { mime: "image/svg+xml", ext: "svg" };
  return null;
}

export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, "$1=$2#$2");
}

export function mediaUsage(store: Store, mediaId: string): string[] {
  const uses: string[] = [];
  for (const post of store.newsPosts) {
    if (post.deletedAt) continue;
    if (post.coverMediaId === mediaId) uses.push(`お知らせ「${post.title}」のカバー画像`);
    else if (post.bodyMarkdown.includes(`/media/${mediaId}`)) uses.push(`お知らせ「${post.title}」の本文`);
  }
  if (store.profile.avatarMediaId === mediaId) uses.push("自己紹介のアイコン");
  if (store.settings.ogpMediaId === mediaId) uses.push("共通OGP画像");
  return uses;
}

export async function saveUpload(file: File, altText: string, uploadedBy: string | null) {
  if (file.size === 0) throw new Error("ファイルが空です");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("ファイルサイズは10MB以下にしてください");
  const buf = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffImage(buf);
  if (!sniffed) throw new Error("対応形式は JPEG / PNG / WebP / GIF / SVG です");
  const id = newId();
  const storageKey = `${id}.${sniffed.ext}`;
  await fs.mkdir(uploadsDir(), { recursive: true });
  const content = sniffed.mime === "image/svg+xml" ? Buffer.from(sanitizeSvg(buf.toString("utf8")), "utf8") : buf;
  await fs.writeFile(path.join(uploadsDir(), storageKey), content);
  const now = nowIso();
  const media = {
    id, storageKey, originalFilename: file.name.slice(0, 200), mimeType: sniffed.mime,
    sizeBytes: content.length, altText, uploadedBy, deletedAt: null, createdAt: now, updatedAt: now,
  };
  await updateStore((store) => {
    store.media.unshift(media);
    audit(store, uploadedBy, "admin", "media.upload", "media", id, media.originalFilename);
  });
  return media;
}
