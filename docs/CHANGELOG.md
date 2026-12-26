# ドキュメント編集履歴

ドキュメント（`docs/` 配下とルート `README.md`）の変更履歴。
仕様や前提が変わる変更は、必ずここに追記する（ルールは
[README.md](README.md) の「整合性を保つためのルール」参照）。

記法:

- 日付は Asia/Tokyo。新しいものを上に書く。
- 種別: 追加 / 変更 / 削除 / 決定（ADR）/ 修正（誤字等）
- 理由や関連する未決事項 ID（Q-xx）、要件 ID（FR-xxx）を添える。

## v0.4.0 — 2026-12-18

- 追加: サイト実装（フェーズ1〜4相当）。
  - Next.js（App Router）+ TypeScript で公開ページ（トップ / お知らせ /
    Qiita 記事 / サービスステータス / 自己紹介）、管理画面（CRUD・
    プレビュー・編集履歴・メディア・監査ログ）、`/api/v1`（公開 / 管理 /
    内部 cron）、SEO（OGP / sitemap / robots）を実装。
  - 認証は自前 OIDC（Discord 第一 IdP + 汎用 OIDC、PKCE、許可リスト、
    Discord OAuth2 フォールバック）。定期処理は CronJob から内部 API。
  - Dockerfile（non-root、standalone）、GitHub Actions（ci / image、
    GHCR へ `sha-<SHA>` タグ push）、Helm チャート
    （Deployment / Service / Ingress / ConfigMap / PVC / CronJob / probe）。
  - 永続化はファイルストア（PVC、単一レプリカ）とし、PostgreSQL /
    Prisma / Tailwind / Auth.js / sharp / zod からの変更を ADR-0006 に記録。
    architecture / api / data-model / flows / requirements を実装に合わせて更新。
- 残課題: 本番デプロイ（Discord アプリ登録・Secret・Ingress/TLS・Q-11）、
  初期データ（Q-02 サービス、Q-06 自己紹介・SNS・素材）、画像派生生成。

## v0.3.0 — 2026-12-15

- 決定: 追加指示「イメージは GHCR、ビルドは Actions、OIDC に Discord を
  使うがこれに限定しない」をドキュメント一式へ反映。
  - イメージは **GHCR**（`ghcr.io/alsace-system/reeldev.jp`）、
    ビルド / push は **GitHub Actions**（PR では push しない、
    `GITHUB_TOKEN` + `packages: write`、`sha-<commit SHA>` タグを正）。
    ワークフロー構成（ci.yml / image.yml）とデプロイ手順を
    architecture.md 5.1 / 5.5 節、flows.md 9 節に明記。ADR-0004 を追加。
    GHCR パッケージの可視性 / pull 認証は Q-11 として追加。
  - OIDC の第一 IdP は **Discord**（issuer `https://discord.com`。
    Discovery / userinfo / JWKS / RS256 / PKCE S256 を公式に確認）。
    ただし限定せず、汎用 OIDC を環境変数
    （`OIDC_ISSUER` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`）で
    併設・差し替え可能にした。許可リストは `iss|sub` 形式で
    複数 IdP 対応。ID トークンが得られない場合の Discord OAuth2
    フォールバックも flows.md / ADR-0005 に明記。ADR-0005 を追加。
  - requirements.md（Q-04 / Q-11、非機能、開発フェーズ）/
    architecture.md（スタック、構成図、環境変数）/ api.md（認証）/
    data-model.md（`users` の Discord での値）/ flows.md
    （ログイン・デプロイ・障害時）を更新。
- 変更: ドキュメント全体のバージョンを v0.3.0 へ更新
  （ADR-0002 / 0003 は履歴として書き換えず、具体化は ADR-0004 / 0005）。

## v0.2.0 — 2026-12-15

- 決定: 未決事項 Q-01 / Q-03 / Q-04 を確定し、ドキュメント一式へ反映。
  - Q-01 ホスティングは **Kubernetes**。アプリを Docker コンテナ化する
    前提に architecture.md（Dockerfile、Helm マニフェスト、Ingress、
    Secret / ConfigMap、永続化・バックアップ、liveness / readiness
    probe、CI でのイメージ build / push）と flows.md（デプロイ・
    CronJob フロー）、requirements.md（非機能・開発フェーズ）を更新。
    ADR-0002 を追加。
  - Q-03 Qiita ユーザー ID は **`riel-hosiduki`**。初期設定（seed）と
    して requirements.md / api.md / data-model.md / flows.md に明記。
    トークンは任意・環境変数（Kubernetes Secret）管理のまま。
  - Q-04 ログイン方式は **OIDC**（Authorization Code + PKCE、Discovery、
    許可リストは `iss` + `sub` / 検証済みメール、セッション管理を明記）。
    IdP の具体名は未指定のため汎用 OIDC 設計とし、issuer 等は
    環境変数で差し替え可能にした。requirements.md / architecture.md /
    api.md / data-model.md（`users` を `oidc_issuer` + `oidc_subject` へ）/
    flows.md（ログインフロー）を更新。ADR-0003 を追加。
- 変更: ドキュメント全体のバージョンを v0.2.0 へ更新
  （ADR-0001 は履歴として書き換えず、該当部分は ADR-0002 / 0003 で置き換え）。

## v0.1.0 — 2026-12-15

- 追加: 要件定義一式を新規作成（依頼「まずは要件定義」）。
  - `docs/requirements.md` — 目的、スコープ、ページ構成、機能要件
    （お知らせ / Qiita / サービスステータス / 自己紹介・SNS /
    管理画面 / メディア）、デザイン・非機能要件、開発フェーズ、
    未決事項 Q-01〜Q-10 と仮決定。
  - `docs/architecture.md` — Next.js + TypeScript + PostgreSQL の
    モノリス案、構成図、ディレクトリ案、拡張性の境界ルール、
    環境変数、デプロイ案 A/B。
  - `docs/api.md` — `/api/v1` の公開 / 管理 / 内部 API、
    レスポンス・エラー形式、認証、キャッシュ、Qiita 連携仕様。
  - `docs/data-model.md` — テーブル定義、整合性ルール
    （公開条件、手動ステータス優先、編集履歴、論理削除）、
    インデックス方針。
  - `docs/flows.md` — 閲覧、投稿・公開、画像アップロード、
    Qiita 同期、ステータス判定、ログイン、障害時、デプロイの各フロー。
  - `docs/README.md` — ドキュメント索引と整合性・編集履歴のルール。
  - `docs/decisions/0001-stack-and-architecture.md` — スタック選定 ADR。
  - ルート `README.md` — サイト概要とドキュメントへの案内を追加。
- 前提: リポジトリ `dev` ブランチは README のみの初期状態であることを確認。
  Qiita API v2 のエンドポイントとレート制限（未認証 60 回/時、
  認証あり 1,000 回/時）を確認して要件へ反映。
- 未決: ホスティング（Q-01）、監視対象サービス（Q-02）、
  Qiita ユーザー ID / トークン（Q-03）、ログイン方式（Q-04）ほか。
  いずれも仮決定を置き、実装開始をブロックしない形にした。
