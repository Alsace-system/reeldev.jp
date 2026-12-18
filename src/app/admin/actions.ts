"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  checkService, mediaUsage, recomputeServiceStatus, saveUpload, SLUG_RE, syncQiita,
} from "@/lib/domain";
import { excerpt } from "@/lib/markdown";
import { audit, newId, nowIso, updateStore } from "@/lib/store";
import type { NewsStatus, ServiceStatus } from "@/lib/types";

async function requireAdmin() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function str(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}
function bool(form: FormData, name: string): boolean {
  return form.get(name) === "on" || form.get(name) === "true";
}
function refresh() {
  revalidatePath("/", "layout");
}

// --------------------------------------------------------------------- news

export async function saveNews(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const title = str(form, "title");
  const slug = str(form, "slug");
  const body = str(form, "bodyMarkdown");
  if (!title || !body) redirect(`/admin/news/${id || "new"}?error=required`);
  if (!SLUG_RE.test(slug)) redirect(`/admin/news/${id || "new"}?error=slug`);
  const status = str(form, "status") as NewsStatus;
  const publishedLocal = str(form, "publishedAt");
  // datetime-local is interpreted as Asia/Tokyo wall time.
  const publishedAt = publishedLocal ? new Date(`${publishedLocal}:00+09:00`).toISOString() : null;
  const fields = {
    slug,
    title: title.slice(0, 120),
    summary: str(form, "summary") || excerpt(body),
    bodyMarkdown: body,
    coverMediaId: str(form, "coverMediaId") || null,
    coverAlt: str(form, "coverAlt"),
    status: (["draft", "published", "scheduled", "archived"] as const).includes(status) ? status : "draft",
    publishedAt:
      status === "published" && !publishedAt ? nowIso() : publishedAt,
    isPinned: bool(form, "isPinned"),
    tags: str(form, "tags").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20),
  };
  let savedId = id;
  try {
    await updateStore((store) => {
      const clash = store.newsPosts.find((p) => p.slug === slug && p.id !== id);
      if (clash) throw new Error("slug-conflict");
      const now = nowIso();
      if (id) {
        const post = store.newsPosts.find((p) => p.id === id);
        if (!post) throw new Error("not-found");
        if (post.slug !== slug) store.slugRedirects[post.slug] = post.id;
        Object.assign(post, fields, { updatedAt: now });
        store.revisions.unshift({
          id: newId(), targetType: "news_post", targetId: post.id,
          snapshot: { ...fields }, editedBy: session.userId, createdAt: now,
        });
        audit(store, session.userId, session.displayName, "news.update", "news_posts", post.id, title);
      } else {
        savedId = newId();
        store.newsPosts.unshift({
          id: savedId, ...fields, authorId: session.userId, deletedAt: null,
          createdAt: now, updatedAt: now,
        });
        store.revisions.unshift({
          id: newId(), targetType: "news_post", targetId: savedId,
          snapshot: { ...fields }, editedBy: session.userId, createdAt: now,
        });
        audit(store, session.userId, session.displayName, "news.create", "news_posts", savedId, title);
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message === "slug-conflict") {
      redirect(`/admin/news/${id || "new"}?error=slug-conflict`);
    }
    throw err;
  }
  refresh();
  redirect(`/admin/news/${savedId}?saved=1`);
}

export async function newsAction(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const action = str(form, "action");
  await updateStore((store) => {
    const post = store.newsPosts.find((p) => p.id === id);
    if (!post) return;
    const now = nowIso();
    if (action === "publish") {
      post.status = "published";
      post.publishedAt = now;
    } else if (action === "archive") post.status = "archived";
    else if (action === "delete") post.deletedAt = now;
    else if (action === "restore") post.deletedAt = null;
    post.updatedAt = now;
    audit(store, session.userId, session.displayName, `news.${action}`, "news_posts", id, post.title);
  });
  refresh();
  redirect("/admin/news");
}

export async function restoreRevision(form: FormData) {
  const session = await requireAdmin();
  const revisionId = str(form, "revisionId");
  let targetId = "";
  await updateStore((store) => {
    const revision = store.revisions.find((r) => r.id === revisionId);
    if (!revision) return;
    targetId = revision.targetId;
    const now = nowIso();
    if (revision.targetType === "news_post") {
      const post = store.newsPosts.find((p) => p.id === revision.targetId);
      if (!post) return;
      const snap = revision.snapshot as Partial<typeof post>;
      const { slug: _slug, ...rest } = snap; // keep current slug/redirects
      Object.assign(post, rest, { updatedAt: now });
      store.revisions.unshift({
        id: newId(), targetType: "news_post", targetId: post.id,
        snapshot: { ...snap, slug: post.slug }, editedBy: session.userId, createdAt: now,
      });
    } else {
      const snap = revision.snapshot as Partial<typeof store.profile>;
      Object.assign(store.profile, snap, { id: 1, updatedAt: now });
      store.revisions.unshift({
        id: newId(), targetType: "profile", targetId: "1",
        snapshot: { ...snap }, editedBy: session.userId, createdAt: now,
      });
    }
    audit(store, session.userId, session.displayName, "revision.restore", revision.targetType, revision.targetId);
  });
  refresh();
  redirect(targetId && targetId !== "1" ? `/admin/news/${targetId}?saved=1` : "/admin/profile?saved=1");
}

// -------------------------------------------------------------------- media

export async function uploadMedia(form: FormData) {
  const session = await requireAdmin();
  const file = form.get("file");
  const back = str(form, "back") || "/admin/media";
  if (!(file instanceof File) || file.size === 0) redirect(`${back}?error=file`);
  try {
    await saveUpload(file as File, str(form, "altText"), session.userId);
  } catch (err) {
    redirect(`${back}?error=${encodeURIComponent(err instanceof Error ? err.message : "upload failed")}`);
  }
  refresh();
  redirect(`${back}?saved=1`);
}

export async function mediaAction(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const action = str(form, "action");
  let blocked = "";
  await updateStore((store) => {
    const media = store.media.find((m) => m.id === id);
    if (!media) return;
    if (action === "alt") {
      media.altText = str(form, "altText");
      media.updatedAt = nowIso();
    } else if (action === "delete") {
      const uses = mediaUsage(store, id);
      if (uses.length > 0 && !bool(form, "force")) {
        blocked = uses.join("、");
        return;
      }
      media.deletedAt = nowIso();
    } else if (action === "restore") media.deletedAt = null;
    audit(store, session.userId, session.displayName, `media.${action}`, "media", id, media.originalFilename);
  });
  refresh();
  redirect(blocked ? `/admin/media?error=${encodeURIComponent(`使用中のため削除できません: ${blocked}（強制削除にチェックで削除）`)}` : "/admin/media?saved=1");
}

// ----------------------------------------------------------- profile / SNS

export async function saveProfile(form: FormData) {
  const session = await requireAdmin();
  await updateStore((store) => {
    const fields = {
      displayName: str(form, "displayName") || store.profile.displayName,
      headline: str(form, "headline"),
      bioMarkdown: str(form, "bioMarkdown"),
      avatarMediaId: str(form, "avatarMediaId") || null,
    };
    Object.assign(store.profile, fields, { updatedAt: nowIso() });
    store.revisions.unshift({
      id: newId(), targetType: "profile", targetId: "1",
      snapshot: { ...fields }, editedBy: session.userId, createdAt: nowIso(),
    });
    audit(store, session.userId, session.displayName, "profile.update", "profile", "1");
  });
  refresh();
  redirect("/admin/profile?saved=1");
}

export async function saveSocialLink(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const url = str(form, "url");
  if (!/^https:\/\//i.test(url)) redirect("/admin/social?error=url");
  await updateStore((store) => {
    const fields = {
      platform: str(form, "platform") || "custom",
      label: str(form, "label"),
      url,
      sortOrder: Number(str(form, "sortOrder")) || 0,
      isVisible: bool(form, "isVisible"),
    };
    const now = nowIso();
    if (id) {
      const link = store.socialLinks.find((l) => l.id === id);
      if (link) Object.assign(link, fields, { updatedAt: now });
    } else {
      store.socialLinks.push({ id: newId(), ...fields, createdAt: now, updatedAt: now });
    }
    audit(store, session.userId, session.displayName, id ? "social.update" : "social.create", "social_links", id, url);
  });
  refresh();
  redirect("/admin/social?saved=1");
}

export async function deleteSocialLink(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  await updateStore((store) => {
    store.socialLinks = store.socialLinks.filter((l) => l.id !== id);
    audit(store, session.userId, session.displayName, "social.delete", "social_links", id);
  });
  refresh();
  redirect("/admin/social?saved=1");
}

// ----------------------------------------------------------------- services

export async function saveService(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const slug = str(form, "slug");
  if (!SLUG_RE.test(slug)) redirect("/admin/services?error=slug");
  await updateStore((store) => {
    const fields = {
      slug,
      name: str(form, "name"),
      description: str(form, "description"),
      url: str(form, "url"),
      checkUrl: str(form, "checkUrl"),
      checkIntervalMinutes: Math.max(1, Number(str(form, "checkIntervalMinutes")) || 5),
      checkTimeoutMs: Math.max(500, Number(str(form, "checkTimeoutMs")) || 5000),
      expectedStatusCodes: str(form, "expectedStatusCodes")
        .split(",").map((s) => Number(s.trim())).filter((n) => n >= 100 && n < 600),
      sortOrder: Number(str(form, "sortOrder")) || 0,
      isVisible: bool(form, "isVisible"),
    };
    if (fields.expectedStatusCodes.length === 0) fields.expectedStatusCodes = [200];
    const now = nowIso();
    if (id) {
      const svc = store.services.find((s) => s.id === id);
      if (svc) {
        Object.assign(svc, fields, { updatedAt: now });
        recomputeServiceStatus(store, svc);
      }
    } else {
      store.services.push({
        id: newId(), ...fields, manualStatus: null, manualMessage: "",
        currentStatus: "unknown", statusSource: "auto", lastCheckedAt: null,
        deletedAt: null, createdAt: now, updatedAt: now,
      });
    }
    audit(store, session.userId, session.displayName, id ? "service.update" : "service.create", "services", id, fields.name);
  });
  refresh();
  redirect("/admin/services?saved=1");
}

export async function serviceAction(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const action = str(form, "action");
  if (action === "check") {
    await requireAdmin();
    await checkService(id);
    refresh();
    redirect("/admin/services?saved=1");
  }
  await updateStore((store) => {
    const svc = store.services.find((s) => s.id === id);
    if (!svc) return;
    if (action === "manual") {
      const status = str(form, "manualStatus");
      svc.manualStatus = status ? (status as ServiceStatus) : null;
      svc.manualMessage = str(form, "manualMessage");
      recomputeServiceStatus(store, svc);
    } else if (action === "delete") svc.deletedAt = nowIso();
    else if (action === "restore") svc.deletedAt = null;
    svc.updatedAt = nowIso();
    audit(store, session.userId, session.displayName, `service.${action}`, "services", id, svc.name);
  });
  refresh();
  redirect("/admin/services?saved=1");
}

// ------------------------------------------------------- articles / settings

export async function syncArticlesAction() {
  await requireAdmin();
  const result = await syncQiita("manual");
  refresh();
  redirect(result.ok ? `/admin/articles?saved=${result.count}` : `/admin/articles?error=${encodeURIComponent(result.error ?? "sync failed")}`);
}

export async function articleAction(form: FormData) {
  const session = await requireAdmin();
  const id = str(form, "id");
  const action = str(form, "action");
  await updateStore((store) => {
    const article = store.articles.find((a) => a.id === id);
    if (!article) return;
    if (action === "hide") article.isHidden = true;
    else if (action === "show") article.isHidden = false;
    else if (action === "pin") article.isPinned = !article.isPinned;
    article.updatedAt = nowIso();
    audit(store, session.userId, session.displayName, `article.${action}`, "external_articles", id, article.title);
  });
  refresh();
  redirect("/admin/articles?saved=1");
}

export async function saveSettings(form: FormData) {
  const session = await requireAdmin();
  await updateStore((store) => {
    store.settings = {
      siteName: str(form, "siteName") || store.settings.siteName,
      siteDescription: str(form, "siteDescription"),
      qiitaUserId: str(form, "qiitaUserId"),
      ogpMediaId: str(form, "ogpMediaId") || null,
    };
    audit(store, session.userId, session.displayName, "settings.update", "site_settings", "");
  });
  refresh();
  redirect("/admin/settings?saved=1");
}
