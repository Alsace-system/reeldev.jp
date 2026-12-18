import { Flash } from "@/components/admin-ui";
import { readStore } from "@/lib/store";
import { saveSettings } from "../actions";

export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const store = await readStore();
  const media = store.media.filter((m) => !m.deletedAt);
  return (
    <>
      <h1>サイト設定</h1>
      <Flash saved={saved} error={error} />
      <form action={saveSettings}>
        <div className="field">
          <label htmlFor="siteName">サイト名</label>
          <input id="siteName" name="siteName" type="text" required defaultValue={store.settings.siteName} />
        </div>
        <div className="field">
          <label htmlFor="siteDescription">説明文（meta description / OGP）</label>
          <input id="siteDescription" name="siteDescription" type="text" defaultValue={store.settings.siteDescription} />
        </div>
        <div className="field">
          <label htmlFor="qiitaUserId">Qiita ユーザー ID</label>
          <input id="qiitaUserId" name="qiitaUserId" type="text" defaultValue={store.settings.qiitaUserId} />
        </div>
        <div className="field">
          <label htmlFor="ogp">共通 OGP 画像</label>
          <select id="ogp" name="ogpMediaId" defaultValue={store.settings.ogpMediaId ?? ""}>
            <option value="">なし</option>
            {media.map((m) => <option key={m.id} value={m.id}>{m.originalFilename}（{m.id.slice(0, 8)}）</option>)}
          </select>
        </div>
        <button className="primary" type="submit">保存</button>
      </form>
    </>
  );
}
