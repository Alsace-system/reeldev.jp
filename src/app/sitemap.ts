import type { MetadataRoute } from "next";
import { publicNews } from "@/lib/domain";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.SITE_URL || "https://reeldev.jp").replace(/\/$/, "");
  const store = await readStore();
  return [
    { url: `${base}/` },
    { url: `${base}/news` },
    { url: `${base}/articles` },
    { url: `${base}/status` },
    { url: `${base}/about` },
    ...publicNews(store).map((p) => ({
      url: `${base}/news/${p.slug}`,
      lastModified: p.updatedAt,
    })),
  ];
}
