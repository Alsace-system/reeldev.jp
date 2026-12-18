import { Flash } from "@/components/admin-ui";
import { formatDateTime } from "@/lib/domain";
import { readStore } from "@/lib/store";
import { restoreRevision, saveProfile, uploadMedia } from "../actions";

export default async function AdminProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const store = await readStore();
  const media = store.media.filter((m) => !m.deletedAt);
  const revisions = store.revisions.filter((r) => r.targetType === "profile");
  return (
    <>
      <h1>自己紹介</h1>
      <Flash saved={saved} error={error} />
      <form action={saveProfile}>
        <div className="field">
          <label htmlFor="displayName">表示名</label>
          <input id="displayName" name="displayName" type="text" required defaultValue={store.profile.displayName} />
        </div>
        <div className="field">
          <label htmlFor="headline">肩書き / 一言</label>
          <input id="headline" name="headline" type="text" defaultValue={store.profile.headline} />
        </div>
        <div className="field">
          <label htmlFor="avatar">アイコン画像（正方形に切り抜いて表示）</label>
          <select id="avatar" name="avatarMediaId" defaultValue={store.profile.avatarMediaId ?? ""}>
            <option value="">なし</option>
            {media.map((m) => <option key={m.id} value={m.id}>{m.originalFilename}（{m.id.slice(0, 8)}）</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="bio">自己紹介文（Markdown）</label>
          <textarea id="bio" name="bioMarkdown" defaultValue={store.profile.bioMarkdown} />
        </div>
        <button className="primary" type="submit">保存</button>
      </form>
      <h2>アイコン画像アップロード</h2>
      <form action={uploadMedia}>
        <input type="hidden" name="back" value="/admin/profile" />
        <div className="field">
          <label htmlFor="file">画像ファイル</label>
          <input id="file" name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" required />
        </div>
        <button type="submit">アップロード</button>
        <p className="small muted">アップロード後、上の「アイコン画像」で選択して保存してください。</p>
      </form>
      {revisions.length > 0 ? (
        <>
          <h2>編集履歴</h2>
          <ul className="list">
            {revisions.map((r) => (
              <li key={r.id}>
                <span className="small muted">{formatDateTime(r.createdAt)}</span>{" "}
                {String((r.snapshot as { displayName?: string }).displayName ?? "")}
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
