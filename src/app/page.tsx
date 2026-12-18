import Link from "next/link";
import { ArticleList, NewsList, ServiceList, SocialLinks, StatusBadge } from "@/components/ui";
import { overallStatus, publicArticles, publicNews, visibleServices } from "@/lib/domain";
import { readStore } from "@/lib/store";

export default async function HomePage() {
  const store = await readStore();
  const news = publicNews(store).slice(0, 5);
  const articles = publicArticles(store).slice(0, 5);
  const services = visibleServices(store);
  return (
    <>
      <section className="hero">
        {store.profile.avatarMediaId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="avatar" src={`/media/${store.profile.avatarMediaId}`} alt={store.profile.displayName} />
        ) : null}
        <div>
          <h1>{store.profile.displayName}</h1>
          {store.profile.headline ? <p className="muted" style={{ margin: 0 }}>{store.profile.headline}</p> : null}
          <SocialLinks links={store.socialLinks} />
        </div>
      </section>

      <h2>お知らせ</h2>
      <NewsList posts={news} />
      <p><Link href="/news">お知らせ一覧 →</Link></p>

      <h2>Qiita の記事</h2>
      <ArticleList articles={articles} />
      <p><Link href="/articles">記事一覧 →</Link></p>

      <h2>サービスステータス</h2>
      <p>全体: <StatusBadge status={overallStatus(services)} /></p>
      <ServiceList services={services} />
      <p><Link href="/status">ステータス詳細 →</Link></p>
    </>
  );
}
