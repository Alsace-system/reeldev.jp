import Link from "next/link";
import { newsAction } from "../actions";
import { formatDateTime } from "@/lib/domain";
import { readStore } from "@/lib/store";

const STATUS_LABEL: Record<string, string> = {
  draft: "下書き", published: "公開", scheduled: "予約公開", archived: "アーカイブ",
};

export default async function AdminNewsPage() {
  const store = await readStore();
  const posts = [...store.newsPosts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <h1>お知らせ</h1>
      <p><Link className="btn primary" href="/admin/news/new">新規作成</Link></p>
      {posts.length === 0 ? <p className="muted">まだありません。</p> : (
        <table>
          <thead><tr><th>タイトル</th><th>状態</th><th>公開日時</th><th>操作</th></tr></thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/admin/news/${p.id}`}>{p.title}</Link>
                  <div className="small muted">/news/{p.slug}{p.deletedAt ? "（ゴミ箱）" : ""}</div>
                </td>
                <td>{STATUS_LABEL[p.status]}{p.isPinned ? "・固定" : ""}</td>
                <td>{formatDateTime(p.publishedAt)}</td>
                <td>
                  <div className="row">
                    <Link className="btn" href={`/admin/news/${p.id}/preview`}>プレビュー</Link>
                    {p.deletedAt ? (
                      <form action={newsAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button name="action" value="restore" type="submit">復元</button>
                      </form>
                    ) : (
                      <>
                        {p.status !== "published" ? (
                          <form action={newsAction}>
                            <input type="hidden" name="id" value={p.id} />
                            <button name="action" value="publish" type="submit">今すぐ公開</button>
                          </form>
                        ) : null}
                        <form action={newsAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <button className="danger" name="action" value="delete" type="submit">ゴミ箱へ</button>
                        </form>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
