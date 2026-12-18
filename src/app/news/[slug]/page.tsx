import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Markdown } from "@/components/ui";
import { formatDateTime, isPublicNews, publicNews } from "@/lib/domain";
import { excerpt } from "@/lib/markdown";
import { readStore } from "@/lib/store";

async function findPost(slug: string) {
  const store = await readStore();
  const post = store.newsPosts.find((p) => p.slug === slug);
  if (post && isPublicNews(post)) return { store, post };
  const redirectedId = store.slugRedirects[slug];
  if (redirectedId) {
    const target = store.newsPosts.find((p) => p.id === redirectedId);
    if (target && isPublicNews(target)) permanentRedirect(`/news/${target.slug}`);
  }
  return null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const found = await findPost(slug);
  if (!found) return { title: "Not Found" };
  const { store, post } = found;
  const description = post.summary || excerpt(post.bodyMarkdown);
  const image = post.coverMediaId ?? store.settings.ogpMediaId;
  return {
    title: post.title,
    description,
    alternates: { canonical: `/news/${post.slug}` },
    openGraph: {
      title: post.title,
      description,
      type: "article",
      publishedTime: post.publishedAt ?? undefined,
      ...(image ? { images: [`/media/${image}`] } : {}),
    },
  };
}

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await findPost(slug);
  if (!found) notFound();
  const { store, post } = found;
  const ordered = publicNews(store).sort((a, b) => (a.publishedAt ?? "").localeCompare(b.publishedAt ?? ""));
  const idx = ordered.findIndex((p) => p.id === post.id);
  const prev = idx > 0 ? ordered[idx - 1] : null;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;
  return (
    <article>
      <p className="small muted">{formatDateTime(post.publishedAt)}</p>
      <h1>{post.title}</h1>
      {post.tags.length > 0 ? (
        <p>{post.tags.map((t) => (
          <Link className="tag" key={t} href={`/news?tag=${encodeURIComponent(t)}`}>{t}</Link>
        ))}</p>
      ) : null}
      {post.coverMediaId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="cover" src={`/media/${post.coverMediaId}`} alt={post.coverAlt || post.title} />
      ) : null}
      <Markdown source={post.bodyMarkdown} />
      <hr />
      <nav className="row" style={{ justifyContent: "space-between" }} aria-label="前後の記事">
        <span>{prev ? <Link href={`/news/${prev.slug}`}>← {prev.title}</Link> : null}</span>
        <span>{next ? <Link href={`/news/${next.slug}`}>{next.title} →</Link> : null}</span>
      </nav>
    </article>
  );
}
