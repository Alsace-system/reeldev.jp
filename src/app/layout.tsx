import type { Metadata } from "next";
import Link from "next/link";
import { readStore } from "@/lib/store";
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const store = await readStore();
  const siteUrl = (process.env.SITE_URL || "https://reeldev.jp").replace(/\/$/, "");
  return {
    metadataBase: new URL(siteUrl),
    title: { default: store.settings.siteName, template: `%s | ${store.settings.siteName}` },
    description: store.settings.siteDescription,
    openGraph: {
      siteName: store.settings.siteName,
      description: store.settings.siteDescription,
      type: "website",
      ...(store.settings.ogpMediaId ? { images: [`/media/${store.settings.ogpMediaId}`] } : {}),
    },
    twitter: { card: "summary_large_image" },
    icons: { icon: "/favicon.svg" },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await readStore();
  return (
    <html lang="ja">
      <body>
        <header className="site">
          <div className="wrap">
            <Link className="brand" href="/">{store.settings.siteName}</Link>
            <nav aria-label="メインナビゲーション">
              <Link href="/news">お知らせ</Link>
              <Link href="/articles">記事</Link>
              <Link href="/status">ステータス</Link>
              <Link href="/about">自己紹介</Link>
            </nav>
          </div>
        </header>
        <main>
          <div className="wrap">{children}</div>
        </main>
        <footer className="site">
          <div className="wrap">
            © {store.profile.displayName} ・ <Link href="/admin">管理画面</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
