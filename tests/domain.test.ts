import { describe, expect, it } from "vitest";
import { isPublicNews, overallStatus, sanitizeSvg, sniffImage } from "@/lib/domain";
import type { NewsPost, Service } from "@/lib/types";

function post(overrides: Partial<NewsPost>): NewsPost {
  return {
    id: "1", slug: "a", title: "t", summary: "", bodyMarkdown: "b",
    coverMediaId: null, coverAlt: "", status: "published",
    publishedAt: "2026-01-01T00:00:00Z", isPinned: false, tags: [],
    authorId: null, deletedAt: null,
    createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("isPublicNews", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  it("shows published posts whose time has come", () => {
    expect(isPublicNews(post({}), now)).toBe(true);
    expect(isPublicNews(post({ status: "scheduled" }), now)).toBe(true);
  });
  it("hides drafts, archived, future and deleted posts", () => {
    expect(isPublicNews(post({ status: "draft" }), now)).toBe(false);
    expect(isPublicNews(post({ status: "archived" }), now)).toBe(false);
    expect(isPublicNews(post({ status: "scheduled", publishedAt: "2027-01-01T00:00:00Z" }), now)).toBe(false);
    expect(isPublicNews(post({ deletedAt: "2026-01-02T00:00:00Z" }), now)).toBe(false);
  });
});

function service(status: Service["currentStatus"]): Service {
  return {
    id: status, slug: status, name: status, description: "", url: "", checkUrl: "",
    checkIntervalMinutes: 5, checkTimeoutMs: 5000, expectedStatusCodes: [200],
    manualStatus: null, manualMessage: "", currentStatus: status, statusSource: "auto",
    lastCheckedAt: null, sortOrder: 0, isVisible: true, deletedAt: null,
    createdAt: "", updatedAt: "",
  };
}

describe("overallStatus", () => {
  it("picks the worst status", () => {
    expect(overallStatus([service("operational"), service("degraded")])).toBe("degraded");
    expect(overallStatus([service("maintenance"), service("major_outage")])).toBe("major_outage");
    expect(overallStatus([service("operational")])).toBe("operational");
    expect(overallStatus([])).toBe("unknown");
  });
});

describe("media sniffing", () => {
  it("detects png/jpeg/gif/webp/svg by magic bytes", () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe("image/png");
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe("image/jpeg");
    expect(sniffImage(Buffer.from("GIF89a"))?.mime).toBe("image/gif");
    expect(sniffImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))?.mime).toBe("image/svg+xml");
    expect(sniffImage(Buffer.from("plain text"))).toBeNull();
  });
  it("sanitizes svg scripts and handlers", () => {
    const out = sanitizeSvg(`<svg onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">x</a></svg>`);
    expect(out).not.toContain("onload");
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("javascript:");
  });
});
