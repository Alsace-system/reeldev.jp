import { Flash } from "@/components/admin-ui";
import { readStore } from "@/lib/store";
import { deleteSocialLink, saveSocialLink } from "../actions";

const PLATFORMS = ["x", "github", "qiita", "youtube", "discord", "zenn", "note", "twitch", "instagram", "custom"];

function LinkForm({ link }: { link?: { id: string; platform: string; label: string; url: string; sortOrder: number; isVisible: boolean } }) {
  const suffix = link?.id ?? "new";
  return (
    <form action={saveSocialLink} className="card">
      <input type="hidden" name="id" value={link?.id ?? ""} />
      <div className="field">
        <label htmlFor={`platform-${suffix}`}>サービス（自由入力可。既知: {PLATFORMS.join(" / ")}）</label>
        <input id={`platform-${suffix}`} name="platform" type="text" list="platforms" defaultValue={link?.platform ?? ""} required />
      </div>
      <div className="field">
        <label htmlFor={`label-${suffix}`}>表示名（例: @username）</label>
        <input id={`label-${suffix}`} name="label" type="text" defaultValue={link?.label ?? ""} />
      </div>
      <div className="field">
        <label htmlFor={`url-${suffix}`}>URL（https:// のみ）</label>
        <input id={`url-${suffix}`} name="url" type="url" required defaultValue={link?.url ?? ""} placeholder="https://…" />
      </div>
      <div className="field">
        <label htmlFor={`order-${suffix}`}>表示順（小さいほど先）</label>
        <input id={`order-${suffix}`} name="sortOrder" type="number" defaultValue={link?.sortOrder ?? 0} />
      </div>
      <div className="field">
        <label className="checkbox">
          <input type="checkbox" name="isVisible" defaultChecked={link?.isVisible ?? true} /> 表示する
        </label>
      </div>
      <button className="primary" type="submit">{link ? "保存" : "追加"}</button>
    </form>
  );
}

export default async function AdminSocialPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const store = await readStore();
  const links = [...store.socialLinks].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <>
      <h1>SNS リンク</h1>
      <Flash saved={saved} error={error === "url" ? "URL は https:// で始めてください。" : error} />
      <datalist id="platforms">
        {PLATFORMS.map((p) => <option key={p} value={p} />)}
      </datalist>
      {links.map((l) => (
        <div key={l.id}>
          <LinkForm link={l} />
          <form action={deleteSocialLink} style={{ marginTop: -6, marginBottom: 16 }}>
            <input type="hidden" name="id" value={l.id} />
            <button className="danger" type="submit">このリンクを削除</button>
          </form>
        </div>
      ))}
      <h2>追加</h2>
      <LinkForm />
    </>
  );
}
