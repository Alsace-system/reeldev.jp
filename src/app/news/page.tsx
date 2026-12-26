import type { Metadata } from "next";
import Link from "next/link";
import { NewsList } from "@/components/ui";
import { publicNews } from "@/lib/domain";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "お知らせ" };
const PER_PAGE = 20;

export default async function NewsPage({ searchParams }: { searchParams: Promise<{ page?: string; tag?: string }> }) {
  const { page: pageParam, tag } = await searchParams;
  const store = await readStore();
  const all = publicNews(store).filter((p) => !tag || p.tags.includes(tag));
  const totalPages = Math.max(1, Math.ceil(all.length / PER_PAGE));
  const page = Math.min(Math.max(1, Number(pageParam) || 1), totalPages);
  const posts = all.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  return (
    <>
      <h1>お知らせ</h1>
      {tag ? <p className="muted">タグ「{tag}」で絞り込み中 <Link href="/news">解除</Link></p> : null}
      <NewsList posts={posts} />
      {totalPages > 1 ? (
        <p className="row">
          {page > 1 ? <Link href={`/news?page=${page - 1}${tag ? `&tag=${encodeURIComponent(tag)}` : ""}`}>← 前へ</Link> : null}
          <span className="muted">{page} / {totalPages}</span>
          {page < totalPages ? <Link href={`/news?page=${page + 1}${tag ? `&tag=${encodeURIComponent(tag)}` : ""}`}>次へ →</Link> : null}
        </p>
      ) : null}
    </>
  );
}
