import { Flash } from "@/components/admin-ui";
import { formatDateTime } from "@/lib/domain";
import { readStore } from "@/lib/store";
import { articleAction, syncArticlesAction } from "../actions";

export default async function AdminArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const store = await readStore();
  const articles = [...store.articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return (
    <>
      <h1>Qiita 記事</h1>
      <Flash saved={saved} error={error} />
      <p className="muted">
        対象ユーザー: @{store.settings.qiitaUserId}（設定画面で変更可能）。
        定期同期は CronJob から1時間ごとに行われます。
      </p>
      <form action={syncArticlesAction}>
        <button className="primary" type="submit">今すぐ同期</button>
      </form>
      <h2>同期履歴</h2>
      {store.syncRuns.length === 0 ? <p className="muted">まだ同期していません。</p> : (
        <ul className="list">
          {store.syncRuns.slice(0, 10).map((r) => (
            <li key={r.id}>
              <span className="small muted">{formatDateTime(r.finishedAt)}</span>{" "}
              {r.trigger === "manual" ? "手動" : "定期"}:{" "}
              {r.status === "success" ? `成功（${r.itemCount ?? 0} 件）` : `失敗（${r.errorMessage ?? ""}）`}
            </li>
          ))}
        </ul>
      )}
      <h2>記事一覧</h2>
      {articles.length === 0 ? <p className="muted">記事はまだありません。同期を実行してください。</p> : (
        <table>
          <thead><tr><th>タイトル</th><th>投稿日</th><th>状態</th><th>操作</th></tr></thead>
          <tbody>
            {articles.map((a) => (
              <tr key={a.id}>
                <td><a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a></td>
                <td>{formatDateTime(a.publishedAt)}</td>
                <td>{a.isHidden ? "非表示" : "表示"}{a.isPinned ? "・固定" : ""}</td>
                <td>
                  <form action={articleAction} className="row">
                    <input type="hidden" name="id" value={a.id} />
                    <button name="action" value={a.isHidden ? "show" : "hide"} type="submit">
                      {a.isHidden ? "表示する" : "非表示にする"}
                    </button>
                    <button name="action" value="pin" type="submit">{a.isPinned ? "固定解除" : "ピン留め"}</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
