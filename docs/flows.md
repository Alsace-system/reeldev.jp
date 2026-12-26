# 主要フロー

- バージョン: v0.4.0
- 最終更新: 2026-12-18
- 状態: 実装済み（予約公開は時刻到来で自動的に公開扱い、手動ステータス優先、自動判定は連続失敗3回で大規模障害）
- 関連: [requirements.md](requirements.md) / [api.md](api.md) /
  [data-model.md](data-model.md) / [architecture.md](architecture.md)

## 1. 訪問者がお知らせを読む

```mermaid
sequenceDiagram
  participant V as 訪問者
  participant App as アプリ（公開ページ）
  participant DB as PostgreSQL
  V->>App: GET /news
  App->>DB: 公開条件（published かつ公開日時到来、未削除）で取得
  DB-->>App: 一覧（ピン留め優先、新しい順）
  App-->>V: 一覧ページ（キャッシュ可）
  V->>App: GET /news/:slug
  App->>DB: slug で取得し公開条件を再確認
  alt 公開条件を満たす
    App-->>V: 詳細ページ（Markdown 描画、OGP 付き）
  else 下書き・予約・削除済み・不存在
    App-->>V: 404（存在の有無を漏らさない）
  end
```

## 2. 管理者がお知らせを投稿・公開する

```mermaid
flowchart TD
  A[管理画面で新規作成] --> B[下書き保存<br/>編集履歴を記録]
  B --> C{画像を使う?}
  C -->|はい| D[画像アップロード<br/>形式・サイズ検証 → 派生画像生成]
  D --> E[カバー設定 / 本文へ挿入、alt 入力]
  C -->|いいえ| F[プレビュー確認]
  E --> F
  F --> G{公開方法}
  G -->|今すぐ公開| H[status=published<br/>published_at=現在時刻]
  G -->|予約公開| I[status=scheduled<br/>published_at=未来日時]
  G -->|下書きのまま| B
  H --> J[公開ページ / API キャッシュ無効化<br/>監査ログ記録]
  I --> K[時刻到来で公開扱い<br/>方式は実装時に統一]
  K --> J
```

- 保存のたびに `content_revisions` へスナップショットを残す。
- 公開後の編集も同じ流れ。slug 変更時は旧 slug のリダイレクトを登録する。
- アーカイブ / 削除は公開面から即座に消え、キャッシュも無効化する。

## 3. 画像アップロード

```mermaid
flowchart TD
  A[ファイル選択 / ドロップ] --> B{形式チェック<br/>JPEG/PNG/WebP/GIF/SVG}
  B -->|許可外| X[415 エラー表示]
  B -->|OK| C{サイズ上限内?<br/>既定 10MB}
  C -->|超過| Y[413 エラー表示]
  C -->|OK| D[実 MIME 検証<br/>拡張子を信用しない]
  D --> E[ストレージへ保存<br/>SVG はサニタイズ]
  E --> F[派生画像生成<br/>リサイズ / WebP]
  F --> G[media レコード作成<br/>alt 入力を促す]
  G --> H[URL を返し、本文 / カバーへ挿入]
```

## 4. Qiita 記事の同期

```mermaid
sequenceDiagram
  participant Cron as Kubernetes CronJob（1時間ごと）
  participant App as アプリ
  participant Qiita as Qiita API v2
  participant DB as PostgreSQL
  Cron->>App: POST /api/v1/internal/cron/qiita-sync（CRON_SECRET）
  App->>DB: サイト設定から Qiita ユーザー ID 取得
  alt ユーザー ID 未設定
    App-->>Cron: スキップ（正常終了として記録）
  else 設定済み
    App->>Qiita: GET /api/v2/users/:user_id/items（per_page=100、ページング）
    alt 成功
      Qiita-->>App: 記事一覧
      App->>DB: external_articles へ upsert（非表示・ピン留め設定は保持）
      App->>DB: sync_runs に成功を記録
    else 失敗（障害・レート制限・タイムアウト）
      App->>DB: sync_runs に失敗を記録（既存キャッシュは保持）
      Note over App,DB: 公開ページは前回データで表示継続（stale）
    end
  end
```

- 対象 Qiita ユーザー ID の初期値は `riel-hosiduki`（Q-03 確定）。
- 管理画面の「今すぐ同期」も同じ処理を手動トリガーで実行する
  （連打防止のクールダウン付き）。
- 訪問者のアクセスでは Qiita API を叩かない。

## 5. サービスステータスの判定

```mermaid
flowchart TD
  A[定期実行 5分ごと] --> B[チェック期限が来たサービスを抽出]
  B --> C[check_url へ HTTP リクエスト<br/>タイムアウト・期待コードで判定]
  C --> D[service_checks に結果記録]
  D --> E{manual_status あり?}
  E -->|あり| F[手動状態を維持<br/>自動結果は記録のみ]
  E -->|なし| G[連続失敗回数などから自動判定]
  G --> H{current_status が変化?}
  F --> H
  H -->|変化した| I[service_status_events に記録<br/>トップ / status のキャッシュ無効化]
  H -->|変化なし| J[終了]
```

- 手動設定の解除（`manual_status = null`）時は、直近の自動結果から
  即座に再判定する。
- 全体サマリーは「最も悪い状態」を代表として表示する
  （例: 1 件でも大規模障害なら全体も障害表示、メンテナンスのみなら
  メンテナンス表示）。優先順位の詳細は実装時に定義し本書へ追記する。

## 6. 管理者ログイン

ログイン方式は OIDC（Q-04 確定、ADR-0003 / 0005）。第一 IdP は
Discord（issuer `https://discord.com`）とし、Discovery 対応の
汎用 OIDC プロバイダも設定追加で併設できるようにする。
ログイン画面では有効化されたプロバイダを選べる。

```mermaid
sequenceDiagram
  participant Admin as 管理者
  participant App as アプリ
  participant IdP as Discord / 汎用OIDC IdP
  Admin->>App: GET /admin
  App-->>Admin: 未ログインのためログイン画面へ
  Admin->>App: ログイン開始
  App->>IdP: Discovery でエンドポイント取得（キャッシュ可）
  App-->>Admin: 認可エンドポイントへリダイレクト（Authorization Code + PKCE、state / nonce 付き）
  Admin->>IdP: IdP で認証
  IdP-->>App: 認可コード（コールバック）
  App->>IdP: トークンエンドポイントでコード交換（PKCE verifier 提示）
  IdP-->>App: ID トークン
  App->>App: 署名・iss・aud・exp・nonce を検証
  alt 許可リスト（iss + sub、または検証済みメール）に含まれる
    App->>App: セッション発行、users へ upsert、監査ログ記録
    App-->>Admin: ダッシュボード表示
  else 許可リスト外
    App-->>Admin: 403（権限がありません）
  end
```

- ログアウトでアプリのセッションを破棄する。Discord 側のセッションは
  終了させない（RP-Initiated Logout は前提にしない）。汎用 OIDC を
  併設した場合も当面はアプリセッション破棄のみとする。
- 基盤構築時に Discord の Discovery
  （`https://discord.com/.well-known/openid-configuration`。issuer /
  userinfo / JWKS / RS256 / PKCE S256 を広告していることを
  2026-12-15 に確認）で実際に ID トークンが得られるスコープと
  クレーム（`sub` / `email` / `email_verified`）を検証する。
  もしアプリ種別等の制約で ID トークンが得られない場合は、
  Discord OAuth2（`identify` / `email` スコープ + `/users/@me`）で
  ユーザー ID を取得し、`iss=https://discord.com` / `sub=ユーザーID`
  に正規化して同じ許可リスト・`users` テーブルで扱う
  （フォールバック。汎用 OIDC 側の設計は変えない）。
- セッション有効期限は目安 7 日（更新付き）。実装時に確定する。
  ID トークン / アクセストークンはブラウザへ渡さない。
- IdP 障害時は管理画面へ入れないが、公開ページには影響させない。

## 7. 自己紹介・SNS の編集

1. 管理画面で表示名・一言・自己紹介文（Markdown）を編集し保存する。
   保存ごとに編集履歴を記録し、公開ページのキャッシュを無効化する。
2. アイコン画像はメディアアップロード（フロー 3）で登録し、
   正方形の派生画像を生成して表示する。
3. SNS リンクは追加・編集・削除・ドラッグ等での並び替え・
   表示切替ができ、保存即時にトップと `/about` へ反映される。
   未知のプラットフォーム名でも汎用アイコンで表示され、壊れない。

## 8. 障害・異常時の振る舞い

| 事象 | 振る舞い |
| --- | --- |
| Qiita API 障害 | 前回同期データで表示継続。管理画面に同期失敗を表示 |
| 監視対象サービス障害 | 自動判定で状態遷移し、履歴に記録。手動メッセージで補足可能 |
| DB 障害 | 公開ページは 500 ではなく、可能な範囲でキャッシュ表示。復旧手順は運用ドキュメント（フェーズ 5） |
| 画像ストレージ障害 | 画像は代替表示（alt / プレースホルダ）でページ自体は表示継続 |
| 不正な入力・アップロード | 項目別エラーを返し、保存しない。監査ログに残すのは成功操作を基本とする |
| 定期実行の二重起動 | upsert と状態変化時のみ記録により、結果が壊れない（冪等）。CronJob の `concurrencyPolicy` でも抑止する |
| OIDC IdP（Discord 等）障害 | そのプロバイダでは管理画面へログインできない（併設プロバイダがあればそちらで可）。公開ページは表示継続。既存セッションは有効期限まで維持する |
| Pod 再起動 / ノード障害 | Kubernetes が Pod を再作成し、readiness probe 通過後に振り分け再開。画像・DB は永続化先（オブジェクトストレージ / PVC / 外部 DB）にあり消えない |

## 9. デプロイ・更新フロー（Q-01 確定: Kubernetes）

詳細は architecture.md 5 節（Helm、probe、Secret / ConfigMap、
永続化・バックアップ、GitHub Actions でのイメージ build / GHCR push）が正。

1. `dev` ブランチで開発し、GitHub Actions の check（lint / 型 / テスト / ビルド）を通す。
2. ドキュメント変更を伴う場合は docs 一式と CHANGELOG を同じ変更に含める。
3. GitHub Actions が Docker イメージを build し、GHCR
   （`ghcr.io/alsace-system/reeldev.jp`）へ `sha-<commit SHA>` タグで
   push する（PR では push しない）。
4. Helm upgrade でイメージタグを差し替えてデプロイする
   （GitOps 導入の有無は基盤構築時に確定）。
   DB マイグレーションは Job として実行し、後方互換を保つ
   （カラム削除は 2 段階で行う）。
5. readiness probe が通ってからトラフィックが新 Pod へ移ることを確認し、
   デプロイ後にトップ・お知らせ・ステータス・管理ログイン（Discord）を確認する。
6. 問題があれば直前のイメージタグへ rollback する（DB は前方互換を前提）。

定期処理（Qiita 同期、ヘルスチェック、バックアップ）は
Kubernetes CronJob から実行し、二重起動しても壊れない冪等な作りにする。
