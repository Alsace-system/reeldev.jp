import { Flash } from "@/components/admin-ui";
import { formatDateTime, mediaUsage } from "@/lib/domain";
import { readStore } from "@/lib/store";
import { mediaAction, uploadMedia } from "../actions";

export default async function AdminMediaPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const store = await readStore();
  return (
    <>
      <h1>メディア</h1>
      <Flash saved={saved} error={error} />
      <form action={uploadMedia}>
        <input type="hidden" name="back" value="/admin/media" />
        <div className="field">
          <label htmlFor="file">画像アップロード（JPEG/PNG/WebP/GIF/SVG、10MB以下）</label>
          <input id="file" name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" required />
        </div>
        <div className="field">
          <label htmlFor="alt">代替テキスト</label>
          <input id="alt" name="altText" type="text" />
        </div>
        <button className="primary" type="submit">アップロード</button>
      </form>
      <h2>一覧</h2>
      {store.media.length === 0 ? <p className="muted">まだありません。</p> : (
        <div className="grid">
          {store.media.map((m) => {
            const uses = mediaUsage(store, m.id);
            return (
              <div className="card" key={m.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="thumb" src={`/media/${m.id}`} alt={m.altText} />
                <div className="small">
                  {m.originalFilename}
                  <br /><span className="muted">{formatDateTime(m.createdAt)} ・ {Math.round(m.sizeBytes / 1024)} KB{m.deletedAt ? " ・ ゴミ箱" : ""}</span>
                  <br /><code>![{m.altText || "alt"}](/media/{m.id})</code>
                  {uses.length > 0 ? <><br />使用中: {uses.join("、")}</> : null}
                </div>
                <form action={mediaAction}>
                  <input type="hidden" name="id" value={m.id} />
                  <div className="field">
                    <label htmlFor={`alt-${m.id}`}>代替テキスト</label>
                    <input id={`alt-${m.id}`} name="altText" type="text" defaultValue={m.altText} />
                  </div>
                  <div className="row">
                    <button name="action" value="alt" type="submit">alt 保存</button>
                    {m.deletedAt ? (
                      <button name="action" value="restore" type="submit">復元</button>
                    ) : (
                      <>
                        <label className="checkbox"><input type="checkbox" name="force" /> 強制</label>
                        <button className="danger" name="action" value="delete" type="submit">削除</button>
                      </>
                    )}
                  </div>
                </form>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
