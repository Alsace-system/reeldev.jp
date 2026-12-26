import Link from "next/link";
import { StatusBadge } from "@/components/ui";
import { formatDateTime, isPublicNews, overallStatus, visibleServices } from "@/lib/domain";
import { readStore } from "@/lib/store";

export default async function AdminDashboard() {
  const store = await readStore();
  const posts = store.newsPosts.filter((p) => !p.deletedAt);
  const drafts = posts.filter((p) => p.status === "draft").length;
  const published = posts.filter((p) => isPublicNews(p)).length;
  const lastSync = store.syncRuns[0];
  const services = visibleServices(store);
  return (
    <>
      <h1>ダッシュボード</h1>
      <div className="grid">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>お知らせ</h3>
          <p>公開中 {published} 件 / 下書き {drafts} 件 / 全 {posts.length} 件</p>
          <p className="row">
            <Link className="btn primary" href="/admin/news/new">新規作成</Link>
            <Link className="btn" href="/admin/news">一覧</Link>
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Qiita 同期</h3>
          <p>
            記事 {store.articles.length} 件
            {lastSync ? (
              <>
                <br />
                最終同期: {formatDateTime(lastSync.finishedAt)}（
                {lastSync.status === "success" ? `成功 ${lastSync.itemCount ?? 0} 件` : `失敗: ${lastSync.errorMessage ?? ""}`}）
              </>
            ) : (
              <><br />まだ同期していません。</>
            )}
          </p>
          <p><Link className="btn" href="/admin/articles">記事管理</Link></p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>サービスステータス</h3>
          <p>全体: <StatusBadge status={overallStatus(services)} />（{services.length} 件）</p>
          <p><Link className="btn" href="/admin/services">サービス管理</Link></p>
        </div>
      </div>
    </>
  );
}
