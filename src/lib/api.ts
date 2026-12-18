import { randomUUID } from "node:crypto";
import { getSessionFromRequest } from "./auth";
import {
  checkService, isPublicNews, mediaUsage, overallStatus, publicArticles, publicNews,
  recomputeServiceStatus, runDueHealthChecks, saveUpload, SLUG_RE, syncQiita, visibleServices,
} from "./domain";
import { excerpt } from "./markdown";
import { audit, newId, nowIso, readStore, updateStore } from "./store";
import type { ServiceStatus, Store } from "./types";

/**
 * REST API implementation for /api/v1 (contract: docs/api.md).
 * Kept in lib/ so it can be unit-tested without Next routing.
 */

function json(data: unknown, status = 200, cache?: string): Response {
  return Response.json(
    { data, meta: { requestId: `req_${randomUUID()}` } },
    { status, headers: cache ? { "Cache-Control": cache } : { "Cache-Control": "no-store" } },
  );
}
function listJson(items: unknown[], page: number, perPage: number, total: number, extraMeta = {}): Response {
  return Response.json(
    {
      data: items,
      meta: {
        requestId: `req_${randomUUID()}`, page, perPage, total,
        totalPages: Math.max(1, Math.ceil(total / perPage)), ...extraMeta,
      },
    },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}
function error(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message, requestId: `req_${randomUUID()}` } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
const notFound = () => error(404, "NOT_FOUND", "見つかりません");
const badRequest = (m: string) => error(400, "VALIDATION_ERROR", m);

function pagination(url: URL): { page: number; perPage: number } {
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("perPage")) || 20));
  return { page, perPage };
}
function pageSlice<T>(items: T[], page: number, perPage: number): T[] {
  return items.slice((page - 1) * perPage, page * perPage);
}

// Simple in-memory rate limit for the public API (60/min/IP).
const buckets = new Map<string, { count: number; resetAt: number }>();
function rateLimited(req: Request): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > 60;
}

function publicPost(store: Store, p: Store["newsPosts"][number]) {
  return {
    id: p.id, slug: p.slug, title: p.title,
    summary: p.summary || excerpt(p.bodyMarkdown),
    bodyMarkdown: p.bodyMarkdown,
    coverImageUrl: p.coverMediaId ? `/media/${p.coverMediaId}` : null,
    coverAlt: p.coverAlt || p.title,
    publishedAt: p.publishedAt, isPinned: p.isPinned, tags: p.tags,
    updatedAt: p.updatedAt,
    _store: undefined as never,
  };
}
function publicService(s: Store["services"][number]) {
  return {
    id: s.id, slug: s.slug, name: s.name, description: s.description, url: s.url || null,
    status: s.currentStatus, statusSource: s.statusSource,
    message: s.manualStatus ? s.manualMessage : "",
    lastCheckedAt: s.lastCheckedAt, sortOrder: s.sortOrder,
  };
}

async function bodyJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = (await req.json()) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
const s = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export async function handleApi(req: Request, segments: string[]): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method;
  const path = segments.join("/");

  // ------------------------------------------------------------ internal cron
  if (path.startsWith("internal/cron/")) {
    if (method !== "POST") return notFound();
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
      return error(401, "UNAUTHORIZED", "認証が必要です");
    }
    if (path === "internal/cron/qiita-sync") return json(await syncQiita("cron"));
    if (path === "internal/cron/health-checks") return json(await runDueHealthChecks());
    if (path === "internal/cron/publish-scheduled") {
      // Scheduled posts become public automatically at publishedAt; nothing to do.
      return json({ ok: true });
    }
    return notFound();
  }

  // ------------------------------------------------------------------- admin
  if (path.startsWith("admin/") || path === "admin") {
    const session = await getSessionFromRequest(req);
    if (!session) return error(401, "UNAUTHORIZED", "ログインが必要です");
    // CSRF: state-changing requests must come from our own origin when Origin is sent.
    if (method !== "GET") {
      const origin = req.headers.get("origin");
      if (origin && new URL(origin).host !== url.host) {
        return error(403, "FORBIDDEN", "Origin が一致しません");
      }
    }
    return handleAdmin(req, segments.slice(1), session.userId, session.displayName);
  }

  // ------------------------------------------------------------------ public
  if (method !== "GET") return notFound();
  if (rateLimited(req)) return error(429, "RATE_LIMITED", "リクエストが多すぎます");
  const store = await readStore();
  const { page, perPage } = pagination(url);

  if (path === "news") {
    const tag = url.searchParams.get("tag");
    const all = publicNews(store).filter((p) => !tag || p.tags.includes(tag));
    return listJson(pageSlice(all, page, perPage).map((p) => {
      const { bodyMarkdown: _b, _store: _s, ...rest } = publicPost(store, p);
      return rest;
    }), page, perPage, all.length);
  }
  if (segments[0] === "news" && segments.length === 2) {
    const post = store.newsPosts.find((p) => p.slug === segments[1]);
    if (!post || !isPublicNews(post)) return notFound();
    const { _store: _s, ...data } = publicPost(store, post);
    return json(data, 200, "public, max-age=60, stale-while-revalidate=300");
  }
  if (path === "articles") {
    const all = publicArticles(store);
    const lastSync = store.syncRuns.find((r) => r.status === "success");
    return listJson(pageSlice(all, page, perPage).map((a) => ({
      id: a.id, provider: a.provider, title: a.title, url: a.url, tags: a.tags,
      likesCount: a.likesCount, stocksCount: a.stocksCount,
      publishedAt: a.publishedAt, updatedAt: a.externalUpdatedAt, isPinned: a.isPinned,
    })), page, perPage, all.length, { syncedAt: lastSync?.finishedAt ?? null });
  }
  if (path === "status") {
    const services = visibleServices(store);
    return json(
      { overall: overallStatus(services), services: services.map(publicService) },
      200, "public, max-age=30, stale-while-revalidate=60",
    );
  }
  if (segments[0] === "status" && segments.length === 2) {
    const service = visibleServices(store).find((x) => x.slug === segments[1]);
    if (!service) return notFound();
    const events = store.serviceEvents.filter((e) => e.serviceId === service.id).slice(0, 20);
    return json({ ...publicService(service), events }, 200, "public, max-age=30, stale-while-revalidate=60");
  }
  if (path === "profile") {
    return json({
      displayName: store.profile.displayName,
      headline: store.profile.headline,
      bioMarkdown: store.profile.bioMarkdown,
      avatarUrl: store.profile.avatarMediaId ? `/media/${store.profile.avatarMediaId}` : null,
      socialLinks: store.socialLinks
        .filter((l) => l.isVisible)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((l) => ({ platform: l.platform, label: l.label, url: l.url })),
    }, 200, "public, max-age=60, stale-while-revalidate=300");
  }
  if (path === "site") {
    return json({
      siteName: store.settings.siteName,
      siteDescription: store.settings.siteDescription,
      qiitaUserId: store.settings.qiitaUserId,
    }, 200, "public, max-age=60, stale-while-revalidate=300");
  }
  return notFound();
}

async function handleAdmin(
  req: Request, seg: string[], actorId: string, actorLabel: string,
): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method;
  const path = seg.join("/");
  const { page, perPage } = pagination(url);
  const store = await readStore();

  if (path === "dashboard" && method === "GET") {
    const posts = store.newsPosts.filter((p) => !p.deletedAt);
    return json({
      news: {
        total: posts.length,
        drafts: posts.filter((p) => p.status === "draft").length,
        published: posts.filter((p) => isPublicNews(p)).length,
      },
      articles: { total: store.articles.length, lastSync: store.syncRuns[0] ?? null },
      services: { overall: overallStatus(visibleServices(store)), total: visibleServices(store).length },
    });
  }

  // news
  if (path === "news" && method === "GET") {
    const status = url.searchParams.get("status");
    const all = store.newsPosts
      .filter((p) => !status || p.status === status)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return listJson(pageSlice(all, page, perPage), page, perPage, all.length);
  }
  if (path === "news" && method === "POST") {
    const body = await bodyJson(req);
    const slug = s(body.slug);
    if (!s(body.title) || !s(body.bodyMarkdown)) return badRequest("title と bodyMarkdown は必須です");
    if (!SLUG_RE.test(slug)) return badRequest("slug の形式が不正です");
    if (store.newsPosts.some((p) => p.slug === slug)) return error(409, "CONFLICT", "slug が重複しています");
    const now = nowIso();
    const post = {
      id: newId(), slug, title: s(body.title).slice(0, 120),
      summary: s(body.summary), bodyMarkdown: s(body.bodyMarkdown),
      coverMediaId: s(body.coverMediaId) || null, coverAlt: s(body.coverAlt),
      status: "draft" as const, publishedAt: null, isPinned: body.isPinned === true,
      tags: Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === "string") : [],
      authorId: actorId, deletedAt: null, createdAt: now, updatedAt: now,
    };
    await updateStore((st) => {
      st.newsPosts.unshift(post);
      st.revisions.unshift({
        id: newId(), targetType: "news_post", targetId: post.id,
        snapshot: { ...post }, editedBy: actorId, createdAt: now,
      });
      audit(st, actorId, actorLabel, "news.create", "news_posts", post.id, post.title);
    });
    return json(post, 201);
  }
  if (seg[0] === "news" && seg[1]) {
    const id = seg[1];
    const post = store.newsPosts.find((p) => p.id === id);
    if (!post) return notFound();
    if (seg.length === 2 && method === "GET") return json(post);
    if (seg.length === 2 && method === "PATCH") {
      const body = await bodyJson(req);
      const slug = body.slug !== undefined ? s(body.slug) : post.slug;
      if (!SLUG_RE.test(slug)) return badRequest("slug の形式が不正です");
      if (store.newsPosts.some((p) => p.slug === slug && p.id !== id)) {
        return error(409, "CONFLICT", "slug が重複しています");
      }
      const updated = await updateStore((st) => {
        const p = st.newsPosts.find((x) => x.id === id)!;
        if (p.slug !== slug) st.slugRedirects[p.slug] = p.id;
        for (const key of ["title", "summary", "bodyMarkdown", "coverAlt"] as const) {
          if (body[key] !== undefined) p[key] = s(body[key]);
        }
        p.slug = slug;
        if (body.coverMediaId !== undefined) p.coverMediaId = s(body.coverMediaId) || null;
        if (body.isPinned !== undefined) p.isPinned = body.isPinned === true;
        if (Array.isArray(body.tags)) p.tags = body.tags.filter((t): t is string => typeof t === "string");
        if (body.status !== undefined && ["draft", "published", "scheduled", "archived"].includes(s(body.status))) {
          p.status = s(body.status) as typeof p.status;
        }
        if (body.publishedAt !== undefined) p.publishedAt = s(body.publishedAt) || null;
        p.updatedAt = nowIso();
        st.revisions.unshift({
          id: newId(), targetType: "news_post", targetId: p.id,
          snapshot: { ...p }, editedBy: actorId, createdAt: nowIso(),
        });
        audit(st, actorId, actorLabel, "news.update", "news_posts", p.id, p.title);
        return p;
      });
      return json(updated);
    }
    if (seg.length === 2 && method === "DELETE") {
      await updateStore((st) => {
        const p = st.newsPosts.find((x) => x.id === id)!;
        p.deletedAt = nowIso();
        audit(st, actorId, actorLabel, "news.delete", "news_posts", id, p.title);
      });
      return json({ ok: true });
    }
    if (seg[2] === "publish" && method === "POST") {
      const body = await bodyJson(req);
      const publishedAt = s(body.publishedAt) || nowIso();
      const updated = await updateStore((st) => {
        const p = st.newsPosts.find((x) => x.id === id)!;
        p.publishedAt = publishedAt;
        p.status = new Date(publishedAt) > new Date() ? "scheduled" : "published";
        p.updatedAt = nowIso();
        audit(st, actorId, actorLabel, "news.publish", "news_posts", id, p.title);
        return p;
      });
      return json(updated);
    }
    if (seg[2] === "archive" && method === "POST") {
      await updateStore((st) => {
        const p = st.newsPosts.find((x) => x.id === id)!;
        p.status = "archived";
        p.updatedAt = nowIso();
        audit(st, actorId, actorLabel, "news.archive", "news_posts", id, p.title);
      });
      return json({ ok: true });
    }
    if (seg[2] === "restore" && method === "POST") {
      await updateStore((st) => {
        const p = st.newsPosts.find((x) => x.id === id)!;
        p.deletedAt = null;
        audit(st, actorId, actorLabel, "news.restore", "news_posts", id, p.title);
      });
      return json({ ok: true });
    }
    if (seg[2] === "revisions" && seg.length === 3 && method === "GET") {
      return json(store.revisions.filter((r) => r.targetType === "news_post" && r.targetId === id));
    }
    if (seg[2] === "revisions" && seg[4] === "restore" && method === "POST") {
      const revision = store.revisions.find((r) => r.id === seg[3] && r.targetId === id);
      if (!revision) return notFound();
      const updated = await updateStore((st) => {
        const p = st.newsPosts.find((x) => x.id === id)!;
        const snap = revision.snapshot as Partial<typeof p>;
        const { slug: _slug, id: _id, ...rest } = snap;
        Object.assign(p, rest, { updatedAt: nowIso() });
        st.revisions.unshift({
          id: newId(), targetType: "news_post", targetId: id,
          snapshot: { ...p }, editedBy: actorId, createdAt: nowIso(),
        });
        audit(st, actorId, actorLabel, "news.revision_restore", "news_posts", id);
        return p;
      });
      return json(updated);
    }
    return notFound();
  }

  // media
  if (path === "media" && method === "GET") {
    return listJson(pageSlice(store.media, page, perPage), page, perPage, store.media.length);
  }
  if (path === "media" && method === "POST") {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return badRequest("file が必要です");
    try {
      const media = await saveUpload(file, s(form?.get("altText")), actorId);
      return json(media, 201);
    } catch (err) {
      const message = err instanceof Error ? err.message : "upload failed";
      return error(message.includes("10MB") ? 413 : 415, "UPLOAD_ERROR", message);
    }
  }
  if (seg[0] === "media" && seg[1]) {
    const media = store.media.find((m) => m.id === seg[1]);
    if (!media) return notFound();
    if (method === "PATCH") {
      const body = await bodyJson(req);
      const updated = await updateStore((st) => {
        const m = st.media.find((x) => x.id === seg[1])!;
        if (body.altText !== undefined) m.altText = s(body.altText);
        m.updatedAt = nowIso();
        audit(st, actorId, actorLabel, "media.update", "media", m.id);
        return m;
      });
      return json(updated);
    }
    if (method === "DELETE") {
      const uses = mediaUsage(store, seg[1]);
      if (uses.length > 0 && url.searchParams.get("force") !== "1") {
        return error(409, "CONFLICT", `使用中です: ${uses.join("、")}`);
      }
      await updateStore((st) => {
        const m = st.media.find((x) => x.id === seg[1])!;
        m.deletedAt = nowIso();
        audit(st, actorId, actorLabel, "media.delete", "media", m.id);
      });
      return json({ ok: true });
    }
    return notFound();
  }

  // profile / social links
  if (path === "profile" && method === "GET") return json(store.profile);
  if (path === "profile" && method === "PUT") {
    const body = await bodyJson(req);
    const updated = await updateStore((st) => {
      Object.assign(st.profile, {
        displayName: s(body.displayName) || st.profile.displayName,
        headline: s(body.headline),
        bioMarkdown: s(body.bioMarkdown),
        avatarMediaId: s(body.avatarMediaId) || null,
        updatedAt: nowIso(),
      });
      st.revisions.unshift({
        id: newId(), targetType: "profile", targetId: "1",
        snapshot: { ...st.profile }, editedBy: actorId, createdAt: nowIso(),
      });
      audit(st, actorId, actorLabel, "profile.update", "profile", "1");
      return st.profile;
    });
    return json(updated);
  }
  if (path === "social-links" && method === "GET") return json(store.socialLinks);
  if (path === "social-links" && method === "POST") {
    const body = await bodyJson(req);
    if (!/^https:\/\//i.test(s(body.url))) return badRequest("url は https:// のみ許可されます");
    const now = nowIso();
    const link = {
      id: newId(), platform: s(body.platform) || "custom", label: s(body.label),
      url: s(body.url), sortOrder: Number(body.sortOrder) || 0,
      isVisible: body.isVisible !== false, createdAt: now, updatedAt: now,
    };
    await updateStore((st) => {
      st.socialLinks.push(link);
      audit(st, actorId, actorLabel, "social.create", "social_links", link.id, link.url);
    });
    return json(link, 201);
  }
  if (path === "social-links/order" && method === "PUT") {
    const body = await bodyJson(req);
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
    await updateStore((st) => {
      ids.forEach((id, i) => {
        const link = st.socialLinks.find((l) => l.id === id);
        if (link) link.sortOrder = i;
      });
      audit(st, actorId, actorLabel, "social.order", "social_links", "");
    });
    return json({ ok: true });
  }
  if (seg[0] === "social-links" && seg[1]) {
    const link = store.socialLinks.find((l) => l.id === seg[1]);
    if (!link) return notFound();
    if (method === "PATCH") {
      const body = await bodyJson(req);
      if (body.url !== undefined && !/^https:\/\//i.test(s(body.url))) return badRequest("url は https:// のみ許可されます");
      const updated = await updateStore((st) => {
        const l = st.socialLinks.find((x) => x.id === seg[1])!;
        if (body.platform !== undefined) l.platform = s(body.platform);
        if (body.label !== undefined) l.label = s(body.label);
        if (body.url !== undefined) l.url = s(body.url);
        if (body.sortOrder !== undefined) l.sortOrder = Number(body.sortOrder) || 0;
        if (body.isVisible !== undefined) l.isVisible = body.isVisible === true;
        l.updatedAt = nowIso();
        audit(st, actorId, actorLabel, "social.update", "social_links", l.id);
        return l;
      });
      return json(updated);
    }
    if (method === "DELETE") {
      await updateStore((st) => {
        st.socialLinks = st.socialLinks.filter((l) => l.id !== seg[1]);
        audit(st, actorId, actorLabel, "social.delete", "social_links", seg[1]);
      });
      return json({ ok: true });
    }
    return notFound();
  }

  // services
  if (path === "services" && method === "GET") return json(store.services);
  if (path === "services" && method === "POST") {
    const body = await bodyJson(req);
    if (!s(body.name) || !SLUG_RE.test(s(body.slug))) return badRequest("name と slug（英小文字・ハイフン）が必要です");
    const now = nowIso();
    const service = {
      id: newId(), slug: s(body.slug), name: s(body.name), description: s(body.description),
      url: s(body.url), checkUrl: s(body.checkUrl),
      checkIntervalMinutes: Math.max(1, Number(body.checkIntervalMinutes) || 5),
      checkTimeoutMs: Math.max(500, Number(body.checkTimeoutMs) || 5000),
      expectedStatusCodes: Array.isArray(body.expectedStatusCodes)
        ? body.expectedStatusCodes.filter((n): n is number => typeof n === "number")
        : [200],
      manualStatus: null, manualMessage: "", currentStatus: "unknown" as ServiceStatus,
      statusSource: "auto" as const, lastCheckedAt: null,
      sortOrder: Number(body.sortOrder) || 0, isVisible: body.isVisible !== false,
      deletedAt: null, createdAt: now, updatedAt: now,
    };
    await updateStore((st) => {
      st.services.push(service);
      audit(st, actorId, actorLabel, "service.create", "services", service.id, service.name);
    });
    return json(service, 201);
  }
  if (path === "services/order" && method === "PUT") {
    const body = await bodyJson(req);
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
    await updateStore((st) => {
      ids.forEach((id, i) => {
        const svc = st.services.find((x) => x.id === id);
        if (svc) svc.sortOrder = i;
      });
      audit(st, actorId, actorLabel, "service.order", "services", "");
    });
    return json({ ok: true });
  }
  if (seg[0] === "services" && seg[1]) {
    const service = store.services.find((x) => x.id === seg[1]);
    if (!service) return notFound();
    if (seg.length === 2 && method === "PATCH") {
      const body = await bodyJson(req);
      const updated = await updateStore((st) => {
        const svc = st.services.find((x) => x.id === seg[1])!;
        for (const key of ["name", "description", "url", "checkUrl"] as const) {
          if (body[key] !== undefined) svc[key] = s(body[key]);
        }
        if (body.slug !== undefined && SLUG_RE.test(s(body.slug))) svc.slug = s(body.slug);
        if (body.checkIntervalMinutes !== undefined) svc.checkIntervalMinutes = Math.max(1, Number(body.checkIntervalMinutes) || 5);
        if (body.checkTimeoutMs !== undefined) svc.checkTimeoutMs = Math.max(500, Number(body.checkTimeoutMs) || 5000);
        if (Array.isArray(body.expectedStatusCodes)) {
          svc.expectedStatusCodes = body.expectedStatusCodes.filter((n): n is number => typeof n === "number");
        }
        if (body.sortOrder !== undefined) svc.sortOrder = Number(body.sortOrder) || 0;
        if (body.isVisible !== undefined) svc.isVisible = body.isVisible === true;
        svc.updatedAt = nowIso();
        recomputeServiceStatus(st, svc);
        audit(st, actorId, actorLabel, "service.update", "services", svc.id, svc.name);
        return svc;
      });
      return json(updated);
    }
    if (seg.length === 2 && method === "DELETE") {
      await updateStore((st) => {
        const svc = st.services.find((x) => x.id === seg[1])!;
        svc.deletedAt = nowIso();
        audit(st, actorId, actorLabel, "service.delete", "services", svc.id, svc.name);
      });
      return json({ ok: true });
    }
    if (seg[2] === "manual-status" && method === "POST") {
      const body = await bodyJson(req);
      const valid: ServiceStatus[] = ["operational", "degraded", "partial_outage", "major_outage", "maintenance", "unknown"];
      const status = body.status === null ? null : (s(body.status) as ServiceStatus);
      if (status !== null && !valid.includes(status)) return badRequest("status が不正です");
      const updated = await updateStore((st) => {
        const svc = st.services.find((x) => x.id === seg[1])!;
        svc.manualStatus = status;
        svc.manualMessage = s(body.message);
        recomputeServiceStatus(st, svc);
        audit(st, actorId, actorLabel, "service.manual_status", "services", svc.id, status ?? "auto");
        return svc;
      });
      return json(updated);
    }
    if (seg[2] === "check" && method === "POST") {
      const ok = await checkService(seg[1]);
      const fresh = await readStore();
      return json({ ok, service: fresh.services.find((x) => x.id === seg[1]) ?? null });
    }
    return notFound();
  }

  // articles / settings / audit
  if (path === "articles/sync" && method === "POST") {
    const lastManual = store.syncRuns.find((r) => r.trigger === "manual");
    if (lastManual && Date.now() - new Date(lastManual.finishedAt).getTime() < 60_000) {
      return error(429, "RATE_LIMITED", "手動同期は1分に1回までです");
    }
    return json(await syncQiita("manual"));
  }
  if (seg[0] === "articles" && seg[1] && method === "PATCH") {
    const article = store.articles.find((a) => a.id === seg[1]);
    if (!article) return notFound();
    const body = await bodyJson(req);
    const updated = await updateStore((st) => {
      const a = st.articles.find((x) => x.id === seg[1])!;
      if (body.isHidden !== undefined) a.isHidden = body.isHidden === true;
      if (body.isPinned !== undefined) a.isPinned = body.isPinned === true;
      a.updatedAt = nowIso();
      audit(st, actorId, actorLabel, "article.update", "external_articles", a.id, a.title);
      return a;
    });
    return json(updated);
  }
  if (path === "settings" && method === "GET") return json(store.settings);
  if (path === "settings" && method === "PUT") {
    const body = await bodyJson(req);
    const updated = await updateStore((st) => {
      st.settings = {
        siteName: s(body.siteName) || st.settings.siteName,
        siteDescription: body.siteDescription !== undefined ? s(body.siteDescription) : st.settings.siteDescription,
        qiitaUserId: body.qiitaUserId !== undefined ? s(body.qiitaUserId) : st.settings.qiitaUserId,
        ogpMediaId: body.ogpMediaId !== undefined ? s(body.ogpMediaId) || null : st.settings.ogpMediaId,
      };
      audit(st, actorId, actorLabel, "settings.update", "site_settings", "");
      return st.settings;
    });
    return json(updated);
  }
  if (path === "audit-logs" && method === "GET") {
    return listJson(pageSlice(store.auditLogs, page, perPage), page, perPage, store.auditLogs.length);
  }
  return notFound();
}
