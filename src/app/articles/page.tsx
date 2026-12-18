import type { Metadata } from "next";
import { ArticleList } from "@/components/ui";
import { formatDateTime, publicArticles } from "@/lib/domain";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "記事" };

export default async function ArticlesPage() {
  const store = await readStore();
  const articles = publicArticles(store);
  const lastSync = store.syncRuns.find((r) => r.status === "success");
  return (
    <>
      <h1>記事</h1>
      <p className="muted">
        Qiita（
        <a href={`https://qiita.com/${store.settings.qiitaUserId}`} target="_blank" rel="noopener noreferrer">
          @{store.settings.qiitaUserId}
        </a>
        ）の記事一覧です。本文は Qiita でお読みください。
        {lastSync ? ` 最終同期: ${formatDateTime(lastSync.finishedAt)}` : ""}
      </p>
      <ArticleList articles={articles} />
    </>
  );
}
