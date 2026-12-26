import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "管理画面", robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  return (
    <>
      <nav className="admin-nav" aria-label="管理画面">
        <Link href="/admin">ダッシュボード</Link>
        <Link href="/admin/news">お知らせ</Link>
        <Link href="/admin/media">メディア</Link>
        <Link href="/admin/profile">自己紹介</Link>
        <Link href="/admin/social">SNS</Link>
        <Link href="/admin/services">サービス</Link>
        <Link href="/admin/articles">Qiita記事</Link>
        <Link href="/admin/settings">設定</Link>
        <Link href="/admin/audit">監査ログ</Link>
        <span className="muted small" style={{ marginLeft: "auto" }}>{session.displayName}</span>
        <form method="post" action="/api/auth/logout">
          <button type="submit">ログアウト</button>
        </form>
      </nav>
      {children}
    </>
  );
}
