# ドキュメント索引

- バージョン: v0.4.0
- 最終更新: 2026-12-18
- 状態: 実装済み v0.4.0（公開ページ・管理画面・API・OIDC・Docker/Actions/Helm）。本番デプロイと Q-02/Q-06/Q-11 等の素材・設定が残課題

## 一覧と役割

| ファイル | 役割 | 主な読者 |
| --- | --- | --- |
| [requirements.md](requirements.md) | 何を作るか。機能要件・非機能要件・スコープ・受入条件・未決事項 | 全員（最初に読む） |
| [architecture.md](architecture.md) | どう作るか。スタック・構成・拡張性・デプロイ | 実装者 |
| [api.md](api.md) | API 契約。エンドポイント・入出力・エラー・認証・キャッシュ | 実装者 |
| [data-model.md](data-model.md) | データ構造。テーブル・型・制約・整合性ルール | 実装者 |
| [flows.md](flows.md) | 処理の流れ。公開・投稿・外部同期・監視・障害時 | 全員 |
| [CHANGELOG.md](CHANGELOG.md) | ドキュメント自体の編集履歴 | 全員 |
| [decisions/0001-stack-and-architecture.md](decisions/0001-stack-and-architecture.md) | スタック選定の意思決定記録（ADR） | 実装者 |
| [decisions/0002-kubernetes-hosting.md](decisions/0002-kubernetes-hosting.md) | ホスティングを Kubernetes とする決定（Q-01） | 実装者・運用者 |
| [decisions/0003-oidc-authentication.md](decisions/0003-oidc-authentication.md) | ログイン方式を OIDC とする決定（Q-04） | 実装者・運用者 |
| [decisions/0004-github-actions-ghcr.md](decisions/0004-github-actions-ghcr.md) | ビルドは GitHub Actions、イメージは GHCR とする決定 | 実装者・運用者 |
| [decisions/0005-discord-oidc-first-provider.md](decisions/0005-discord-oidc-first-provider.md) | OIDC の第一 IdP を Discord とし、汎用 OIDC を併設可能にする決定（Q-04 補足） | 実装者・運用者 |
| [decisions/0006-file-store-for-mvp.md](decisions/0006-file-store-for-mvp.md) | MVP の永続化はファイルストア（PVC）、PostgreSQL は将来移行とする決定 | 実装者・運用者 |

## 整合性を保つためのルール

1. **単一の正（single source of truth）**
   - 機能の有無・優先度は `requirements.md` が正。
   - エンドポイント・入出力形式は `api.md` が正。
   - テーブル・カラム・制約は `data-model.md` が正。
   - 同じ内容を複数ファイルに詳しく書かず、リンクで参照する。
     要約を書く場合は「正」のファイル名を添える。
2. **変更はセットで**
   仕様変更時は、影響するファイルを同じコミット / PR で更新する。
   例: お知らせに項目追加 → requirements（要件）+ data-model（カラム）+
   api（入出力）+ flows（必要なら）+ CHANGELOG（履歴）。
3. **編集履歴**
   すべてのドキュメント変更は [CHANGELOG.md](CHANGELOG.md) に
   日付・変更者・変更内容・理由を追記する。Git の履歴だけに頼らない
   （非エンジニアでも追えるようにするため）。
4. **バージョン**
   ドキュメント全体で 1 つのバージョンを持つ（各ファイル冒頭に記載）。
   - パッチ（0.1.x）: 誤字・表現修正など仕様に影響しない変更
   - マイナー（0.x.0）: 機能追加・仕様変更（後方互換あり）
   - メジャー（x.0.0）: スコープや前提の大きな変更
   バージョンを上げたら全ファイル冒頭と CHANGELOG を揃える。
5. **意思決定は ADR**
   スタック・認証方式・ホスティングなど後から覆しにくい判断は
   `docs/decisions/NNNN-タイトル.md` に記録する。決定を覆すときは
   旧 ADR を書き換えず、新 ADR で「置き換え（Supersedes）」を明記する。
6. **未決事項の扱い**
   決まっていないことは各ファイルに散らさず、
   `requirements.md` の「未決事項（Q-xx）」に集約する。
   仮決めで進める場合は「仮決定（デフォルト）」を明記し、
   決まったら該当箇所と CHANGELOG を更新する。
7. **用語の統一**
   「お知らせ」「記事（Qiita）」「サービスステータス」「自己紹介」
   「SNS リンク」「管理画面」の呼称を全ドキュメントで統一する。
   コード上の識別子は英語（news / article / service / profile /
   social_link / admin）を使い、対応表は data-model.md に置く。
