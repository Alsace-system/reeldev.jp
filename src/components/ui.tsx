import Link from "next/link";
import { formatDateTime, STATUS_LABELS } from "@/lib/domain";
import { renderMarkdown } from "@/lib/markdown";
import type { ExternalArticle, NewsPost, Service, ServiceStatus, SocialLink } from "@/lib/types";

export function Markdown({ source }: { source: string }) {
  return <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />;
}

export function StatusBadge({ status }: { status: ServiceStatus }) {
  return (
    <span>
      <span className={`status-dot st-${status}`} aria-hidden="true" />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function NewsList({ posts }: { posts: NewsPost[] }) {
  if (posts.length === 0) return <p className="muted">お知らせはまだありません。</p>;
  return (
    <ul className="list">
      {posts.map((post) => (
        <li key={post.id}>
          <div className="small muted">
            {formatDateTime(post.publishedAt)}
            {post.isPinned ? " ・ 固定" : ""}
          </div>
          <Link className="title" href={`/news/${post.slug}`}>{post.title}</Link>
          {post.summary ? <div className="muted">{post.summary}</div> : null}
          {post.tags.length > 0 ? (
            <div>{post.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function ArticleList({ articles }: { articles: ExternalArticle[] }) {
  if (articles.length === 0) return <p className="muted">記事はまだ同期されていません。</p>;
  return (
    <ul className="list">
      {articles.map((a) => (
        <li key={a.id}>
          <div className="small muted">
            {formatDateTime(a.publishedAt)} ・ ♥ {a.likesCount} ・ ストック {a.stocksCount}
            {a.isPinned ? " ・ 固定" : ""}
          </div>
          <a className="title" href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a>
          {a.tags.length > 0 ? (
            <div>{a.tags.map((t) => <span className="tag" key={t}>{t}</span>)}</div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const PLATFORM_LABELS: Record<string, string> = {
  x: "X", twitter: "X", github: "GitHub", qiita: "Qiita", youtube: "YouTube",
  discord: "Discord", zenn: "Zenn", note: "note", twitch: "Twitch", instagram: "Instagram",
};

export function SocialLinks({ links }: { links: SocialLink[] }) {
  const visible = links.filter((l) => l.isVisible).sort((a, b) => a.sortOrder - b.sortOrder);
  if (visible.length === 0) return null;
  return (
    <ul className="social">
      {visible.map((l) => (
        <li key={l.id}>
          <a href={l.url} target="_blank" rel="noopener noreferrer">
            {PLATFORM_LABELS[l.platform.toLowerCase()] ?? l.platform}
            {l.label ? ` ${l.label}` : ""}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ServiceList({ services }: { services: Service[] }) {
  if (services.length === 0) return <p className="muted">監視対象のサービスはまだ登録されていません。</p>;
  return (
    <ul className="list">
      {services.map((s) => (
        <li key={s.id}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="title">
              {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> : s.name}
            </span>
            <StatusBadge status={s.currentStatus} />
          </div>
          {s.description ? <div className="muted">{s.description}</div> : null}
          {s.manualStatus && s.manualMessage ? <div>{s.manualMessage}</div> : null}
          {s.lastCheckedAt ? (
            <div className="small muted">最終確認: {formatDateTime(s.lastCheckedAt)}</div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
