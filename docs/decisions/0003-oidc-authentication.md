# ADR-0003: 管理画面のログイン方式は OIDC とする

- 状態: 決定（Accepted）
- 日付: 2026-12-15
- 関連: [../requirements.md](../requirements.md) Q-04 /
  [../architecture.md](../architecture.md) / [../api.md](../api.md) /
  [../data-model.md](../data-model.md) / [../flows.md](../flows.md) 6 節 /
  [0001-stack-and-architecture.md](0001-stack-and-architecture.md)
  （認証に関する部分を置き換える）

## 背景

要件定義 v0.1.0 時点ではログイン方式（Q-04）が未決で、
仮決定として GitHub OAuth + 許可リストを置いていた。
2026-12-15 に、ログイン方式は OIDC とすることが確定した。
利用する IdP（自前 Keycloak / Authentik、Google、GitHub 連携の
OIDC プロバイダ等）の具体名は未指定である。

## 決定

- 管理画面の認証は **OIDC（OpenID Connect）** とする。
  フローは Authorization Code Flow + PKCE、エンドポイントは
  Discovery（`/.well-known/openid-configuration`）で取得する。
- 特定 IdP に依存しない汎用 OIDC として設計する。
  `OIDC_ISSUER` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` を
  環境変数（Kubernetes では ConfigMap / Secret）で設定し、
  IdP を差し替えてもコード変更が不要な形にする。
- ログイン可否は許可リストで制御する。第一の照合キーは
  `iss` + `sub`（`ADMIN_OIDC_SUBJECTS`）、補助として検証済み
  メールアドレス（`email_verified` が真の場合のみ、
  `ADMIN_OIDC_EMAILS`）を使えるようにする。
- ID トークンは署名・`iss`・`aud`・`exp`・`nonce` を検証する。
  トークンはブラウザへ渡さず、セッションはサーバー側で管理し、
  Cookie は httpOnly / Secure / SameSite=Lax とする
  （有効期限の目安 7 日・更新付き。実装時に確定）。
- `users` テーブルは `oidc_issuer` + `oidc_subject`（複合 UNIQUE）と
  検証済みメールを持ち、パスワードは持たない。
  許可されたユーザーは初回ログイン時に upsert する。
- 実装ライブラリは Auth.js の汎用 OIDC プロバイダを第一候補とする。

## 理由

- パスワードを自前保管せず、認証の強度（MFA 等）を IdP 側に委ねられる。
- 汎用 OIDC にしておくことで、IdP の選定・移行が設定変更で済む。
- `sub` を照合キーにすることで、メールアドレス変更に左右されない。

## 影響・トレードオフ

- IdP 障害時は管理画面へログインできない（公開ページには影響させない）。
  既存セッションは有効期限まで維持する。
- IdP 確定時に、リダイレクト URI 登録、許可リストへ登録する
  `sub` の取得手順、ログアウト方式（RP-Initiated Logout の要否）を
  運用ドキュメントへ追記する必要がある。
- メール照合を使う場合、`email_verified` を確認しないと
  なりすましの余地があるため、検証済みの場合のみ許可する。

## 見直し条件

- 利用 IdP が確定し、IdP 固有の制約・推奨設定が判明したとき
- 管理者が複数名になり、権限分離（ロール）が必要になったとき
