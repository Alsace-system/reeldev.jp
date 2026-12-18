import type { Metadata } from "next";
import { devLoginEnabled, providers } from "@/lib/auth";

export const metadata: Metadata = { title: "ログイン" };

const ERRORS: Record<string, string> = {
  forbidden: "このアカウントには管理権限がありません。許可リスト（ADMIN_OIDC_SUBJECTS）を確認してください。",
  idp: "IdP 側でエラーが発生しました。",
  state: "ログインセッションが切れました。もう一度お試しください。",
  exchange: "トークン交換に失敗しました。IdP の設定（リダイレクト URI 等）を確認してください。",
  provider: "指定されたログインプロバイダは設定されていません。",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const list = providers();
  return (
    <>
      <h1>管理者ログイン</h1>
      {error ? <div className="notice error">{ERRORS[error] ?? "ログインに失敗しました。"}</div> : null}
      {list.length === 0 && !devLoginEnabled() ? (
        <div className="notice">
          ログインプロバイダが未設定です。環境変数 <code>DISCORD_CLIENT_ID</code> /{" "}
          <code>DISCORD_CLIENT_SECRET</code>（または汎用 OIDC の <code>OIDC_*</code>）と{" "}
          <code>ADMIN_OIDC_SUBJECTS</code> を設定してください。手順は README を参照。
        </div>
      ) : null}
      <div className="row">
        {list.map((p) => (
          <a key={p.id} className="btn primary" href={`/api/auth/login/${p.id}`}>
            {p.label} でログイン
          </a>
        ))}
        {devLoginEnabled() ? (
          <form method="post" action="/api/auth/dev-login">
            <button type="submit">開発用ログイン（ローカルのみ）</button>
          </form>
        ) : null}
      </div>
    </>
  );
}
