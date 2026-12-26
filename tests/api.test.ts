import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "reeldev-test-"));
process.env.AUTH_SECRET = "test-secret";
process.env.CRON_SECRET = "cron-test";

const { handleApi } = await import("@/lib/api");
const { createSessionCookie, upsertAdminUser } = await import("@/lib/auth");

let cookie = "";
beforeAll(async () => {
  const user = await upsertAdminUser({
    issuer: "https://discord.com", subject: "42", email: null,
    emailVerified: false, displayName: "tester",
  });
  cookie = (await createSessionCookie(user)).split(";")[0];
});

function req(pathname: string, init: RequestInit = {}, auth = false): Request {
  return new Request(`http://localhost${pathname}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { Cookie: cookie } : {}),
      ...(init.headers ?? {}),
    },
  });
}
const seg = (pathname: string) => pathname.replace("/api/v1/", "").split("/");

describe("public API", () => {
  it("returns seeded site settings with the Qiita id", async () => {
    const res = await handleApi(req("/api/v1/site"), seg("/api/v1/site"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.qiitaUserId).toBe("riel-hosiduki");
  });

  it("hides drafts and shows published news", async () => {
    const create = await handleApi(
      req("/api/v1/admin/news", {
        method: "POST",
        body: JSON.stringify({ title: "Hello", slug: "hello", bodyMarkdown: "本文" }),
      }, true),
      seg("/api/v1/admin/news"),
    );
    expect(create.status).toBe(201);
    const { data } = await create.json();

    let res = await handleApi(req("/api/v1/news/hello"), seg("/api/v1/news/hello"));
    expect(res.status).toBe(404); // still a draft

    const publish = await handleApi(
      req(`/api/v1/admin/news/${data.id}/publish`, { method: "POST", body: "{}" }, true),
      seg(`/api/v1/admin/news/${data.id}/publish`),
    );
    expect(publish.status).toBe(200);

    res = await handleApi(req("/api/v1/news/hello"), seg("/api/v1/news/hello"));
    expect(res.status).toBe(200);
    expect((await res.json()).data.title).toBe("Hello");
  });

  it("rejects unauthenticated admin access and bad cron secret", async () => {
    const res = await handleApi(req("/api/v1/admin/news"), seg("/api/v1/admin/news"));
    expect(res.status).toBe(401);
    const cron = await handleApi(
      req("/api/v1/internal/cron/health-checks", { method: "POST" }),
      seg("/api/v1/internal/cron/health-checks"),
    );
    expect(cron.status).toBe(401);
  });

  it("manual status overrides auto and shows in public status", async () => {
    const create = await handleApi(
      req("/api/v1/admin/services", {
        method: "POST",
        body: JSON.stringify({ name: "Svc", slug: "svc" }),
      }, true),
      seg("/api/v1/admin/services"),
    );
    const { data } = await create.json();
    const manual = await handleApi(
      req(`/api/v1/admin/services/${data.id}/manual-status`, {
        method: "POST",
        body: JSON.stringify({ status: "maintenance", message: "作業中" }),
      }, true),
      seg(`/api/v1/admin/services/${data.id}/manual-status`),
    );
    expect(manual.status).toBe(200);
    const res = await handleApi(req("/api/v1/status"), seg("/api/v1/status"));
    const body = await res.json();
    expect(body.data.overall).toBe("maintenance");
    expect(body.data.services[0].message).toBe("作業中");
  });
});
