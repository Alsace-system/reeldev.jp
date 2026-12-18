import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/ui";
import { formatDateTime } from "@/lib/domain";
import { readStore } from "@/lib/store";

export default async function NewsPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await readStore();
  const post = store.newsPosts.find((p) => p.id === id);
  if (!post) notFound();
  return (
    <article>
      <div className="notice">プレビュー（状態: {post.status}）。公開ページと同じ見た目です。</div>
      <p className="small muted">{formatDateTime(post.publishedAt)}</p>
      <h1>{post.title}</h1>
      {post.coverMediaId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="cover" src={`/media/${post.coverMediaId}`} alt={post.coverAlt || post.title} />
      ) : null}
      <Markdown source={post.bodyMarkdown} />
      <p><Link className="btn" href={`/admin/news/${post.id}`}>編集へ戻る</Link></p>
    </article>
  );
}
