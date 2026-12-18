import { formatDateTime } from "@/lib/domain";
import { readStore } from "@/lib/store";

export default async function AdminAuditPage() {
  const store = await readStore();
  return (
    <>
      <h1>監査ログ</h1>
      {store.auditLogs.length === 0 ? <p className="muted">まだありません。</p> : (
        <table>
          <thead><tr><th>日時</th><th>操作者</th><th>操作</th><th>対象</th><th>詳細</th></tr></thead>
          <tbody>
            {store.auditLogs.slice(0, 200).map((log) => (
              <tr key={log.id}>
                <td>{formatDateTime(log.createdAt)}</td>
                <td>{log.actorLabel}</td>
                <td><code>{log.action}</code></td>
                <td>{log.targetType}</td>
                <td>{log.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
