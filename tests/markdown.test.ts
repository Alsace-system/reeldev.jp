import { describe, expect, it } from "vitest";
import { excerpt, renderMarkdown } from "@/lib/markdown";

describe("renderMarkdown", () => {
  it("renders headings, emphasis and lists", () => {
    const html = renderMarkdown("# 見出し\n\n**太字** と *斜体*\n\n- a\n- b");
    expect(html).toContain("<h2>見出し</h2>");
    expect(html).toContain("<strong>太字</strong>");
    expect(html).toContain("<em>斜体</em>");
    expect(html).toContain("<li>a</li>");
  });

  it("escapes raw HTML and scripts", () => {
    const html = renderMarkdown("<script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("rejects javascript: links and keeps https links", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("href");
    expect(renderMarkdown("[x](https://example.com)")).toContain('href="https://example.com"');
    expect(renderMarkdown("![alt](/media/abc)")).toContain('src="/media/abc"');
  });

  it("keeps code spans unformatted", () => {
    expect(renderMarkdown("`**not bold**`")).toContain("<code>**not bold**</code>");
  });
});

describe("excerpt", () => {
  it("strips markdown syntax", () => {
    expect(excerpt("# Title\n\nHello **world**")).toBe("Title Hello world");
  });
});
