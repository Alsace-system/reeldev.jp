import type { Metadata } from "next";
import { ServiceList, StatusBadge } from "@/components/ui";
import { formatDateTime, overallStatus, visibleServices } from "@/lib/domain";
import { readStore } from "@/lib/store";

export const metadata: Metadata = { title: "サービスステータス" };

export default async function StatusPage() {
  const store = await readStore();
  const services = visibleServices(store);
  const overall = overallStatus(services);
  const nameById = new Map(store.services.map((s) => [s.id, s.name]));
  const events = store.serviceEvents.slice(0, 20);
  return (
    <>
      <h1>サービスステータス</h1>
      <div className="card">
        {services.length === 0 ? (
          "監視対象のサービスはまだ登録されていません。"
        ) : overall === "operational" ? (
          <>すべてのサービスが正常です（<StatusBadge status={overall} />）</>
        ) : (
          <>現在の全体ステータス: <StatusBadge status={overall} /></>
        )}
      </div>
      <ServiceList services={services} />
      <h2>状態変化の履歴</h2>
      {events.length === 0 ? (
        <p className="muted">履歴はまだありません。</p>
      ) : (
        <ul className="list">
          {events.map((e) => (
            <li key={e.id}>
              <span className="small muted">{formatDateTime(e.createdAt)}</span>{" "}
              {nameById.get(e.serviceId) ?? "サービス"}: <StatusBadge status={e.fromStatus} /> →{" "}
              <StatusBadge status={e.toStatus} />
              {e.message ? <div className="muted">{e.message}</div> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
