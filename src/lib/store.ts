import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Store } from "./types";

/**
 * Persistence boundary (see docs/decisions/0006-file-store-for-mvp.md).
 * The whole site state lives in one JSON document under DATA_DIR, written
 * atomically (tmp file + rename) behind an in-process queue. This assumes a
 * single replica; the functions below are the only place that knows about
 * the storage format, so a PostgreSQL implementation can replace them
 * without touching pages, API routes or domain logic.
 */

export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || "./data");
}
export function uploadsDir(): string {
  return path.join(dataDir(), "uploads");
}
function storePath(): string {
  return path.join(dataDir(), "store.json");
}

export function nowIso(): string {
  return new Date().toISOString();
}
export function newId(): string {
  return randomUUID();
}

export function seedStore(): Store {
  const now = nowIso();
  return {
    version: 1,
    users: [],
    newsPosts: [],
    revisions: [],
    articles: [],
    syncRuns: [],
    services: [],
    serviceChecks: [],
    serviceEvents: [],
    profile: {
      id: 1,
      displayName: "星月りえる",
      headline: "",
      bioMarkdown: "自己紹介は管理画面から編集できます。",
      avatarMediaId: null,
      updatedAt: now,
    },
    socialLinks: [],
    media: [],
    settings: {
      siteName: "reeldev.jp",
      siteDescription: "星月りえるの公式サイト",
      qiitaUserId: "riel-hosiduki",
      ogpMediaId: null,
    },
    auditLogs: [],
    slugRedirects: {},
  };
}

let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function readStoreFile(): Promise<Store> {
  try {
    const raw = await fs.readFile(storePath(), "utf8");
    const parsed = JSON.parse(raw) as Store;
    if (parsed.version !== 1) throw new Error(`unsupported store version: ${String(parsed.version)}`);
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      const seed = seedStore();
      await writeStoreFile(seed);
      return seed;
    }
    throw err;
  }
}

async function writeStoreFile(store: Store): Promise<void> {
  await fs.mkdir(dataDir(), { recursive: true });
  const tmp = `${storePath()}.tmp-${process.pid}-${randomUUID()}`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tmp, storePath());
}

/** Read a consistent snapshot. Callers must not mutate the result. */
export function readStore(): Promise<Store> {
  return enqueue(readStoreFile);
}

/**
 * Read-modify-write under the queue. `fn` mutates the store in place and may
 * return a value; throwing aborts the write.
 */
export function updateStore<T>(fn: (store: Store) => T | Promise<T>): Promise<T> {
  return enqueue(async () => {
    const store = await readStoreFile();
    const result = await fn(store);
    await writeStoreFile(store);
    return result;
  });
}

export function audit(
  store: Store,
  actorId: string | null,
  actorLabel: string,
  action: string,
  targetType: string,
  targetId: string,
  detail = "",
): void {
  store.auditLogs.unshift({
    id: newId(),
    actorId,
    actorLabel,
    action,
    targetType,
    targetId,
    detail: detail.slice(0, 500),
    createdAt: nowIso(),
  });
  // Keep the log bounded for a personal site.
  if (store.auditLogs.length > 2000) store.auditLogs.length = 2000;
}
