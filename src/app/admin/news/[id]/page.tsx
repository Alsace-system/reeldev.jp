import Link from "next/link";
import { notFound } from "next/navigation";
import { Flash } from "@/components/admin-ui";
import { formatDateTime } from "@/lib/domain";
import { readStore } from "@/lib/store";
import { restoreRevision, saveNews, uploadMedia } from "../../actions";

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  // Convert UTC ISO to Asia/Tokyo wall time for datetime-local.
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
  return parts.replace(" ", "T");
}

const ERRORS: Record<string, string> = {
  required: "タイトルと本文は必須です。",
  slug: "slug は英小文字・数字・ハイフンのみで入力してください。",
  "slug-conflict": "その slug は既に使われています。",
};

export default async function AdminNewsEditPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { saved, error } = await searchParams;
  const store = await readStore();
  const isNew = id === "new";
  const post = isNew ? null : store.newsPosts.find((p) => p.id === id);
  if (!isNew && !post) notFound();
  const media = store.media.filter((m) => !m.deletedAt);
  const revisions = post
    ? store.revisions.filter((r) => r.targetType === "news_post" && r.targetId === post.id)
    : [];
  return (
    <>
      <h1>{isNew ? "お知らせを作成" : "お知らせを編集"}</h1>
      <Flash saved={saved} error={error ? (ERRORS[error] ?? error) : undefined} />
      <form action={saveNews}>
        <input type="hidden" name="id" value={post?.id ?? ""} />
        <div className="field">
          <label htmlFor="title">タイトル</label>
          <input id="title" name="title" type="text" required maxLength={120} defaultValue={post?.title ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="slug">slug（URL）</label>
          <input id="slug" name="slug" type="text" required pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="hello-world" defaultValue={post?.slug ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="summary">要約（空欄なら本文から自動生成）</label>
          <input id="summary" name="summary" type="text" defaultValue={post?.summary ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="body">本文（Markdown）</label>
          <textarea id="body" name="bodyMarkdown" required defaultValue={post?.bodyMarkdown ?? ""} />
          <p className="small muted">画像は下のアップロード後、<code>![alt](/media/画像ID)</code> の形式で挿入できます。</p>
        </div>
        <div className="field">
          <label htmlFor="cover">カバー画像</label>
          <select id="cover" name="coverMediaId" defaultValue={post?.coverMediaId ?? ""}>
            <option value="">なし</option>
            {media.map((m) => (
              <option key={m.id} value={m.id}>{m.originalFilename}（{m.id.slice(0, 8)}）</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="coverAlt">カバー画像の代替テキスト</label>
          <input id="coverAlt" name="coverAlt" type="text" defaultValue={post?.coverAlt ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="tags">タグ（カンマ区切り）</label>
          <input id="tags" name="tags" type="text" defaultValue={post?.tags.join(", ") ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="status">状態</label>
          <select id="status" name="status" defaultValue={post?.status ?? "draft"}>
            <option value="draft">下書き</option>
            <option value="published">公開</option>
            <option value="scheduled">予約公開</option>
            <option value="archived">アーカイブ（非公開）</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="publishedAt">公開日時（日本時間。予約公開では未来日時を指定）</label>
          <input id="publishedAt" name="publishedAt" type="datetime-local" defaultValue={toLocalInput(post?.publishedAt ?? null)} />
        </div>
        <div className="field">
          <label className="checkbox">
            <input type="checkbox" name="isPinned" defaultChecked={post?.isPinned ?? false} /> ピン留め（固定表示）
          </label>
        </div>
        <div className="row">
          <button className="primary" type="submit">保存</button>
          {post ? <Link className="btn" href={`/admin/news/${post.id}/preview`}>プレビュー</Link> : null}
          <Link className="btn" href="/admin/news">一覧へ</Link>
        </div>
      </form>

      <h2>画像アップロード</h2>
      <form action={uploadMedia}>
        <input type="hidden" name="back" value={`/admin/news/${id}`} />
        <div className="field">
          <label htmlFor="file">画像ファイル（JPEG/PNG/WebP/GIF/SVG、10MB以下）</label>
          <input id="file" name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" required />
        </div>
        <div className="field">
          <label htmlFor="alt">代替テキスト</label>
          <input id="alt" name="altText" type="text" />
        </div>
        <button type="submit">アップロード</button>
        <p className="small muted">アップロード後はメディア一覧で ID を確認し、本文へ挿入するかカバー画像に選んでください。</p>
      </form>

      {revisions.length > 0 ? (
        <>
          <h2>編集履歴</h2>
          <ul className="list">
            {revisions.map((r) => (
              <li key={r.id}>
                <span className="small muted">{formatDateTime(r.createdAt)}</span>{" "}
                {String((r.snapshot as { title?: string }).title ?? "")}
                <form action={restoreRevision} style={{ display: "inline", marginLeft: 12 }}>
                  <input type="hidden" name="revisionId" value={r.id} />
                  <button type="submit">この版へ復元</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
