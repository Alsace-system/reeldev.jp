# API 構造

- バージョン: v0.4.0
- 最終更新: 2026-12-18
- 状態: 実装済み（`src/lib/api.ts`。変更は CHANGELOG に残す）
- 関連: [requirements.md](requirements.md) / [data-model.md](data-model.md) /
  [flows.md](flows.md) / [architecture.md](architecture.md)

## 1. 基本方針

- REST スタイル。ベースパスは `/api/v1`。破壊的変更は `/api/v2` を切り、
  旧バージョンは移行期間を置いて廃止する。
- 公開ページは原則サーバー内でデータ取得し、公開 API は
  外部利用・将来のフロント分離・ステータス参照に備えた契約として提供する。
  どちらも同じドメインロジック（`features/*`）を通し、結果を一致させる。
- 入力は API 境界で明示的に検証する（ADR-0006）。
- 日時は ISO 8601（UTC、`2026-12-15T12:00:00Z`）で返す。表示変換はクライアント側。
- ID は内部 UUID を返してよいが、公開 URL の識別子は slug を使う。

### 1.1 レスポンス形式

成功時:

```json
{
  "data": { },
  "meta": { "requestId": "req_..." }
}
```

一覧時（ページネーション）:

```json
{
  "data": [ ],
  "meta": {
    "requestId": "req_...",
    "page": 1,
    "perPage": 20,
    "total": 42,
    "totalPages": 3
  }
}
```

- `page` は 1 始まり、`perPage` は既定 20・最大 100。
- 並び順は各エンドポイントで固定（原則 新しい順）。
  任意ソートが必要になったら `sort` パラメータを追加する（後方互換）。

エラー時:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "入力内容を確認してください",
    "details": [{ "field": "slug", "message": "使用できない文字が含まれています" }],
    "requestId": "req_..."
  }
}
```

| HTTP | code 例 | 意味 |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | 入力検証エラー（details に項目別理由） |
| 401 | `UNAUTHORIZED` | 未ログイン |
| 403 | `FORBIDDEN` | ログイン済みだが権限なし（許可リスト外） |
| 404 | `NOT_FOUND` | 存在しない / 非公開（下書きの存在を漏らさないため公開 API では 404） |
| 409 | `CONFLICT` | slug 重複などの競合 |
| 413 | `PAYLOAD_TOO_LARGE` | アップロード上限超過 |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 許可外のファイル形式 |
| 429 | `RATE_LIMITED` | レート制限 |
| 500 | `INTERNAL_ERROR` | サーバーエラー（詳細はログのみ、レスポンスに出さない） |

### 1.2 認証・認可

- 管理 API はセッション Cookie（httpOnly / Secure / SameSite=Lax）必須。
- 管理者ログインは OIDC（Authorization Code + PKCE、Discovery。
  Q-04 確定、ADR-0003 / 0005）。第一 IdP は Discord
  （issuer `https://discord.com`、コールバックは
  `/api/auth/callback/discord`）とし、汎用 OIDC プロバイダも
  設定追加で併設できる（コールバック `/api/auth/callback/oidc`）。
  認証エンドポイントは自前実装の
  `/api/auth/*`（`login/[provider]`、`callback/[provider]`、`logout`）を用い、
  本書の `/api/v1` 契約には含めない。
  IdP から受け取る ID トークンは署名・`iss`・`aud`・`exp`・`nonce`
  を検証し、許可リスト（`iss|sub`、または検証済みメール）に
  無いユーザーは 403 とする。アクセストークン / ID トークンを
  クライアントへ露出させず、セッションはサーバー側で管理する
  （有効期限の目安は flows.md 参照）。
- 状態変更（POST / PATCH / DELETE）は CSRF 対策（トークンまたは
  Origin チェック）を適用する。
- 定期実行用内部 API は `Authorization: Bearer <CRON_SECRET>` で保護し、
  ユーザーセッションでは呼べないように分ける。
- 公開 API は認証不要。ただしレート制限（目安: IP あたり 60 回/分）をかける。

### 1.3 キャッシュ

- 公開 API の GET は `Cache-Control: public, max-age=60, stale-while-revalidate=300`
  を基本とし、更新系操作で該当ページ / API のキャッシュを無効化する。
- 管理 API とプレビューは `no-store`。
- ステータス API は鮮度優先で `max-age=30` 程度。

## 2. 公開 API（認証不要）

| メソッド / パス | 内容 |
| --- | --- |
| `GET /api/v1/news?page=&perPage=&tag=` | 公開済みお知らせ一覧（ピン留め優先 → 公開日時降順） |
| `GET /api/v1/news/:slug` | お知らせ詳細（本文 Markdown + 描画用情報、カバー画像） |
| `GET /api/v1/articles?provider=qiita&page=&perPage=` | 外部記事一覧（非表示を除く、新しい順）。`meta` に最終同期時刻 `syncedAt` を含める |
| `GET /api/v1/status` | 全サービスの現在状態 + 全体サマリー |
| `GET /api/v1/status/:slug` | 個別サービスの状態 + 直近の状態変化履歴 |
| `GET /api/v1/profile` | 自己紹介 + アイコン + 表示中 SNS リンク（表示順） |
| `GET /api/v1/site` | サイト名・説明など公開してよい設定のみ |
| `GET /api/health/live` | Kubernetes liveness probe 用（依存先チェックなし、詳細情報なし） |
| `GET /api/health/ready` | Kubernetes readiness probe 用（DB 接続等の可否のみ） |

公開 API が返してはいけないもの: 下書き・予約・アーカイブのお知らせ、
非表示の SNS / サービス / 記事、監査ログ、内部設定、秘密情報。

## 3. 管理 API（要ログイン）

### 3.1 お知らせ

| メソッド / パス | 内容 |
| --- | --- |
| `GET /api/v1/admin/news?status=&page=&perPage=` | 全状態の一覧（管理用） |
| `POST /api/v1/admin/news` | 作成（既定は下書き） |
| `GET /api/v1/admin/news/:id` | 詳細（編集用） |
| `PATCH /api/v1/admin/news/:id` | 更新（部分更新。保存ごとに編集履歴を記録） |
| `POST /api/v1/admin/news/:id/publish` | 公開（`publishedAt` 指定で予約公開も可） |
| `POST /api/v1/admin/news/:id/archive` | アーカイブ（非公開化） |
| `DELETE /api/v1/admin/news/:id` | 論理削除（ゴミ箱へ） |
| `POST /api/v1/admin/news/:id/restore` | ゴミ箱から復元 |
| `GET /api/v1/admin/news/:id/revisions` | 編集履歴一覧 |
| `POST /api/v1/admin/news/:id/revisions/:revisionId/restore` | 過去版へ復元（新しい履歴として記録） |

### 3.2 メディア

| メソッド / パス | 内容 |
| --- | --- |
| `GET /api/v1/admin/media?page=&perPage=` | メディア一覧 |
| `POST /api/v1/admin/media` | アップロード（multipart/form-data。形式・サイズ検証、派生画像生成） |
| `PATCH /api/v1/admin/media/:id` | alt テキスト等の更新 |
| `DELETE /api/v1/admin/media/:id` | 論理削除（使用中なら 409 + 使用箇所を返す） |

### 3.3 自己紹介・SNS

| メソッド / パス | 内容 |
| --- | --- |
| `GET /api/v1/admin/profile` | 自己紹介（編集用） |
| `PUT /api/v1/admin/profile` | 自己紹介の更新（編集履歴を記録） |
| `GET /api/v1/admin/social-links` | SNS リンク一覧（非表示含む） |
| `POST /api/v1/admin/social-links` | SNS リンク追加 |
| `PATCH /api/v1/admin/social-links/:id` | SNS リンク更新 |
| `DELETE /api/v1/admin/social-links/:id` | SNS リンク削除 |
| `PUT /api/v1/admin/social-links/order` | 並び順の一括更新（ID 配列を受け取る） |

### 3.4 サービスステータス

| メソッド / パス | 内容 |
| --- | --- |
| `GET /api/v1/admin/services` | サービス一覧（設定含む） |
| `POST /api/v1/admin/services` | サービス追加 |
| `PATCH /api/v1/admin/services/:id` | サービス設定更新 |
| `DELETE /api/v1/admin/services/:id` | 論理削除 |
| `PUT /api/v1/admin/services/order` | 並び順の一括更新 |
| `POST /api/v1/admin/services/:id/manual-status` | 手動ステータス設定（`status` + `message`。`status: null` で自動判定へ戻す） |
| `POST /api/v1/admin/services/:id/check` | ヘルスチェックを即時実行 |

### 3.5 記事連携・設定・監査

| メソッド / パス | 内容 |
| --- | --- |
| `POST /api/v1/admin/articles/sync` | Qiita 手動再同期（結果を返す。連打防止にクールダウン） |
| `PATCH /api/v1/admin/articles/:id` | 記事の非表示 / ピン留め切替 |
| `GET /api/v1/admin/settings` | サイト設定取得 |
| `PUT /api/v1/admin/settings` | サイト設定更新（許可キーのみ） |
| `GET /api/v1/admin/audit-logs?page=&perPage=` | 監査ログ閲覧 |
| `GET /api/v1/admin/dashboard` | ダッシュボード要約 |

## 4. 内部 API（定期実行用）

| メソッド / パス | 内容 |
| --- | --- |
| `POST /api/v1/internal/cron/qiita-sync` | Qiita 同期（目安 1 時間ごと。Kubernetes CronJob から実行） |
| `POST /api/v1/internal/cron/health-checks` | 期限が来たサービスのヘルスチェック（目安 5 分ごと） |
| `POST /api/v1/internal/cron/publish-scheduled` | 予約公開の遷移（方式を採用した場合） |

- すべて `CRON_SECRET` 必須。二重実行されても壊れない冪等な作りにする
  （upsert、状態変化時のみ履歴記録、など）。
- 実行結果は `sync_runs` / 監査ログ / アプリログに残す。

## 5. 外部 API 連携（Qiita）

- 対象ユーザー ID は `riel-hosiduki`（Q-03 確定。サイト設定の初期値で、管理画面から変更可能）。
- `GET https://qiita.com/api/v2/users/:user_id/items?page=&per_page=100`
  （初期値では `.../users/riel-hosiduki/items`）
- 認証: 任意で `Authorization: Bearer <QIITA_ACCESS_TOKEN>`（`read_qiita`）。
  トークンは環境変数（Kubernetes Secret）で管理し、DB には保存しない。
  レート制限は未認証 60 回/時、認証あり 1,000 回/時。
- タイムアウト（目安 10 秒）とリトライ（指数バックオフ、最大 2 回）を設ける。
- 失敗時は既存キャッシュを保持し、`sync_runs` に失敗を記録する。
  公開ページは stale データで表示を継続する（FR-QIITA-05）。
- レスポンスのうち使う項目だけを `external_articles` に写す
  （data-model.md 3.4）。Qiita 側の仕様変更に備え、未知項目は無視する。

## 6. バージョニングと互換性

- フィールド追加・任意パラメータ追加は後方互換として v1 内で行う。
- フィールド削除・意味変更・必須化は破壊的変更として v2 で行う。
- 廃止予定の項目は、まずドキュメントと CHANGELOG で告知してから消す。
