# reeldev.jp

星月りえるの公式サイト

シンプルな見た目を保ちながら、画像対応のお知らせ、Qiita の記事一覧、
サービスステータス、自己紹介（アイコン・SNS リンク）と、それらを
管理画面から編集できる仕組みを備えるサイトです。

## 機能

- 公開ページ: トップ / お知らせ（一覧・詳細・タグ・ピン留め・予約公開・
  slug リダイレクト）/ Qiita 記事（自動同期・stale 表示）/
  サービスステータス（手動 + ヘルスチェック・履歴）/ 自己紹介・SNS
- 管理画面 `/admin`: お知らせ CRUD・プレビュー・編集履歴復元、
  メディア（画像アップロード・alt・使用中警告）、自己紹介・SNS、
  サービス（手動ステータス・即時チェック）、Qiita 手動同期、
  サイト設定、監査ログ
- 認証: OIDC（Authorization Code + PKCE）。第一 IdP は Discord、
  汎用 OIDC も環境変数で併設可能。許可リスト（`iss|sub`）方式
- API: `/api/v1`（公開 / 管理 / 定期実行用内部 API。契約は
  [docs/api.md](docs/api.md)）
- SEO: メタ情報・OGP・sitemap.xml・robots.txt

## 技術構成

- Next.js（App Router）+ TypeScript strict、素の CSS（ダークモードは OS 追従）
- 永続化: `DATA_DIR` 配下の JSON ファイルストア + 画像ディレクトリ
  （単一レプリカ前提。判断は
  [ADR-0006](docs/decisions/0006-file-store-for-mvp.md)）
- CI / ビルド: GitHub Actions（`.github/workflows/ci.yml` / `image.yml`）
- イメージ: GHCR `ghcr.io/alsace-system/reeldev.jp`
  （タグ `sha-<commit SHA>` が正、`dev` は補助）
- デプロイ: Kubernetes + Helm（`deploy/helm/reeldev/`）

## ローカル開発

```bash
npm ci
cp .env.example .env   # 必要に応じて編集
AUTH_DEV_LOGIN=1 npm run dev   # http://localhost:3000
```

`AUTH_DEV_LOGIN=1`（開発時のみ有効、本番では無効）でログイン画面に
開発用ログインボタンが出ます。データは `./data/`（`DATA_DIR` で変更可）に
保存され、初回起動時に初期データ（Qiita ID `riel-hosiduki` 等）が入ります。

確認コマンド:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## 本番デプロイ（Kubernetes）

1. Discord Developer Portal でアプリを作成し、OAuth2 リダイレクト URI に
   `https://reeldev.jp/api/auth/callback/discord` を登録する。
   自分の Discord ユーザー ID を控える。
2. Secret を作成する（実値は Git に入れない）:

   ```bash
   kubectl create secret generic reeldev-secrets \
     --from-literal=AUTH_SECRET='<長いランダム文字列>' \
     --from-literal=DISCORD_CLIENT_SECRET='<Discord の Client Secret>' \
     --from-literal=CRON_SECRET='<長いランダム文字列>' \
     --from-literal=QIITA_ACCESS_TOKEN='<任意>'
   ```

3. GHCR パッケージが private の間は pull 用 Secret を作り、
   `image.pullSecrets` に指定する（Q-11）。
4. Helm でデプロイする:

   ```bash
   helm upgrade --install reeldev deploy/helm/reeldev \
     --set image.tag=sha-<commit SHA> \
     --set config.discordClientId='<Discord の Client ID>' \
     --set config.adminOidcSubjects='https://discord.com|<Discord ユーザーID>'
   ```

   Ingress / TLS（cert-manager 等）の方式はクラスタに合わせて
   `ingress.annotations` / `ingress.className` を調整してください。
5. デプロイ後、トップ・お知らせ・ステータス・管理ログインを確認する。
   問題があれば直前の `sha-` タグへ rollback する。

定期処理（Qiita 同期: 1時間ごと、ヘルスチェック: 5分ごと）は
Helm チャート同梱の CronJob が内部 API を叩きます。
バックアップは PVC（`/data`）のスナップショット、または
`store.json` と `uploads/` のコピーで取れます。

汎用 OIDC を併設する場合は `OIDC_ISSUER` / `OIDC_CLIENT_ID`
（ConfigMap: `config.oidcIssuer` 等）と `OIDC_CLIENT_SECRET`（Secret）を
設定し、リダイレクト URI `https://reeldev.jp/api/auth/callback/oidc` を
IdP に登録してください。許可リストにはその IdP の `iss|sub` も追加します。

## ドキュメント

| ドキュメント | 内容 |
| --- | --- |
| [docs/requirements.md](docs/requirements.md) | 要件定義（機能・非機能・スコープ・受入条件・未決事項） |
| [docs/architecture.md](docs/architecture.md) | 技術スタック・構成・拡張方針・デプロイ |
| [docs/api.md](docs/api.md) | API 構造（公開 API / 管理 API / エラー形式 / 認証） |
| [docs/data-model.md](docs/data-model.md) | データモデル（構造・制約・整合性ルール） |
| [docs/flows.md](docs/flows.md) | 主要フロー（公開・投稿・同期・監視・ログイン等） |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | ドキュメントの編集履歴 |
| [docs/decisions/](docs/decisions/0001-stack-and-architecture.md) | 意思決定記録（ADR。0002: Kubernetes、0003: OIDC、0004: GitHub Actions + GHCR、0005: Discord 第一 IdP、0006: ファイルストア） |

## ステータス

- v0.4.0（2026-12-18）: サイト実装完了（公開ページ・管理画面・API・
  OIDC 認証・Dockerfile・GitHub Actions・Helm チャート）。
  本番デプロイには Discord アプリ登録・Secret 作成・クラスタ側設定が必要。
- 残課題: Q-02（監視対象サービスの初期登録）、Q-06（ブランド素材・
  自己紹介文・SNS 一覧）、Q-11（GHCR 可視性）、画像派生生成、
  PostgreSQL 移行（必要になった時点）。

## ドキュメント更新ルール（要約）

- 仕様を変えたら、関連ドキュメント（要件 / API / データモデル / フロー）を
  同じ変更で揃え、[docs/CHANGELOG.md](docs/CHANGELOG.md) に履歴を残す。
- 大きな技術判断は ADR として `docs/decisions/` に追加し、覆す場合は
  新しい ADR で置き換える（過去の ADR は書き換えない）。
- 詳細は [docs/README.md](docs/README.md) を参照。
