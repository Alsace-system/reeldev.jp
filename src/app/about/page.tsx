import type { Metadata } from "next";
import { Markdown, SocialLinks } from "@/components/ui";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "自己紹介" };

export default async function AboutPage() {
  const store = await readStore();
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
        </div>
      </section>
      <Markdown source={store.profile.bioMarkdown} />
      <h2>SNS</h2>
      <SocialLinks links={store.socialLinks} />
      {store.socialLinks.filter((l) => l.isVisible).length === 0 ? (
        <p className="muted">SNS リンクはまだ登録されていません。</p>
      ) : null}
    </>
  );
}
