# reeldev.jp

星月りえるの公式サイト

シンプルな見た目を保ちながら、画像対応のお知らせ、Qiita の記事一覧、
サービスステータス、自己紹介（アイコン・SNS リンク）と、それらを
管理画面から編集できる仕組みを備えるサイトです。

## ドキュメント

実装前にまず要件定義を固める方針です。ドキュメント一式は
[`docs/`](docs/README.md) にあります。

| ドキュメント | 内容 |
| --- | --- |
| [docs/requirements.md](docs/requirements.md) | 要件定義（機能・非機能・スコープ・受入条件・未決事項） |
| [docs/architecture.md](docs/architecture.md) | 技術スタック案・構成・拡張方針・デプロイ案 |
| [docs/api.md](docs/api.md) | API 構造（公開 API / 管理 API / エラー形式 / 認証） |
| [docs/data-model.md](docs/data-model.md) | データモデル（テーブル・制約・整合性ルール） |
| [docs/flows.md](docs/flows.md) | 主要フロー（公開・投稿・同期・監視・ログイン等） |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | ドキュメントの編集履歴 |
| [docs/decisions/](docs/decisions/0001-stack-and-architecture.md) | 意思決定記録（ADR。0002: Kubernetes、0003: OIDC、0004: GitHub Actions + GHCR、0005: Discord 第一 IdP） |

## ステータス

- 現在: 要件定義フェーズ（v0.3.0、2026-12-15）。ホスティング（Kubernetes）、
  Qiita ユーザー ID（`riel-hosiduki`）、ログイン方式（OIDC、第一 IdP は
  Discord・汎用 OIDC 併設可）、CI / ビルド（GitHub Actions）、
  コンテナイメージ（GHCR: `ghcr.io/alsace-system/reeldev.jp`）を確定済み
- 実装コードは未着手。要件定義の確認後に基盤構築へ進む。

## ドキュメント更新ルール（要約）

- 仕様を変えたら、関連ドキュメント（要件 / API / データモデル / フロー）を
  同じ変更で揃え、[docs/CHANGELOG.md](docs/CHANGELOG.md) に履歴を残す。
- 大きな技術判断は ADR として `docs/decisions/` に追加し、覆す場合は
  新しい ADR で置き換える（過去の ADR は書き換えない）。
- 詳細は [docs/README.md](docs/README.md) を参照。
