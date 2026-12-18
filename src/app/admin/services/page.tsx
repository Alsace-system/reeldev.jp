import { Flash } from "@/components/admin-ui";
import { StatusBadge } from "@/components/ui";
import { formatDateTime, STATUS_LABELS } from "@/lib/domain";
import { readStore } from "@/lib/store";
import type { Service } from "@/lib/types";
import { saveService, serviceAction } from "../actions";

function ServiceForm({ service }: { service?: Service }) {
  const s = service?.id ?? "new";
  return (
    <form action={saveService} className="card">
      <input type="hidden" name="id" value={service?.id ?? ""} />
      {service ? (
        <p style={{ marginTop: 0 }}>
          現在: <StatusBadge status={service.currentStatus} />
          <span className="muted small">
            （{service.statusSource === "manual" ? "手動" : "自動"}
            {service.lastCheckedAt ? ` / 最終確認 ${formatDateTime(service.lastCheckedAt)}` : ""}）
          </span>
        </p>
      ) : null}
      <div className="field"><label htmlFor={`name-${s}`}>名前</label>
        <input id={`name-${s}`} name="name" type="text" required defaultValue={service?.name ?? ""} /></div>
      <div className="field"><label htmlFor={`slug-${s}`}>slug</label>
        <input id={`slug-${s}`} name="slug" type="text" required pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={service?.slug ?? ""} /></div>
      <div className="field"><label htmlFor={`desc-${s}`}>説明</label>
        <input id={`desc-${s}`} name="description" type="text" defaultValue={service?.description ?? ""} /></div>
      <div className="field"><label htmlFor={`url-${s}`}>利用者向け URL</label>
        <input id={`url-${s}`} name="url" type="url" defaultValue={service?.url ?? ""} placeholder="https://…" /></div>
      <div className="field"><label htmlFor={`check-${s}`}>ヘルスチェック URL（空欄なら手動のみ）</label>
        <input id={`check-${s}`} name="checkUrl" type="url" defaultValue={service?.checkUrl ?? ""} placeholder="https://…/health" /></div>
      <div className="field"><label htmlFor={`interval-${s}`}>チェック間隔（分）</label>
        <input id={`interval-${s}`} name="checkIntervalMinutes" type="number" min={1} defaultValue={service?.checkIntervalMinutes ?? 5} /></div>
      <div className="field"><label htmlFor={`timeout-${s}`}>タイムアウト（ms）</label>
        <input id={`timeout-${s}`} name="checkTimeoutMs" type="number" min={500} step={500} defaultValue={service?.checkTimeoutMs ?? 5000} /></div>
      <div className="field"><label htmlFor={`codes-${s}`}>正常とみなすステータスコード（カンマ区切り）</label>
        <input id={`codes-${s}`} name="expectedStatusCodes" type="text" defaultValue={service?.expectedStatusCodes.join(",") ?? "200"} /></div>
      <div className="field"><label htmlFor={`order-${s}`}>表示順</label>
        <input id={`order-${s}`} name="sortOrder" type="number" defaultValue={service?.sortOrder ?? 0} /></div>
      <div className="field"><label className="checkbox">
        <input type="checkbox" name="isVisible" defaultChecked={service?.isVisible ?? true} /> 公開ページに表示する</label></div>
      <button className="primary" type="submit">{service ? "保存" : "追加"}</button>
    </form>
  );
}

export default async function AdminServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { saved, error } = await searchParams;
  const store = await readStore();
  const services = [...store.services].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <>
      <h1>サービスステータス</h1>
      <Flash saved={saved} error={error === "slug" ? "slug は英小文字・数字・ハイフンのみです。" : error} />
      {services.map((svc) => (
        <div key={svc.id}>
          <ServiceForm service={svc} />
          <form action={serviceAction} className="card">
            <input type="hidden" name="id" value={svc.id} />
            <div className="field">
              <label htmlFor={`manual-${svc.id}`}>手動ステータス（自動判定より優先）</label>
              <select id={`manual-${svc.id}`} name="manualStatus" defaultValue={svc.manualStatus ?? ""}>
                <option value="">自動判定に従う</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`msg-${svc.id}`}>メッセージ</label>
              <input id={`msg-${svc.id}`} name="manualMessage" type="text" defaultValue={svc.manualMessage} />
            </div>
            <div className="row">
              <button name="action" value="manual" type="submit">手動ステータスを保存</button>
              <button name="action" value="check" type="submit">今すぐチェック</button>
              {svc.deletedAt ? (
                <button name="action" value="restore" type="submit">復元</button>
              ) : (
                <button className="danger" name="action" value="delete" type="submit">削除</button>
              )}
            </div>
            {svc.deletedAt ? <p className="small muted">削除済み（公開ページに表示されません）</p> : null}
          </form>
        </div>
      ))}
      <h2>サービスを追加</h2>
      <ServiceForm />
    </>
  );
}
