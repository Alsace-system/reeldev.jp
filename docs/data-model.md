# データモデル

- バージョン: v0.4.0
- 最終更新: 2026-12-18
- 状態: 実装済み（`src/lib/types.ts` と本書を常に一致させる。永続化はファイルストア、ADR-0006）
- 関連: [requirements.md](requirements.md) / [api.md](api.md) /
  [flows.md](flows.md)

## 1. 共通ルール

- 主キーは `id`（UUID）。外部公開 URL には slug 等の
  人間可読な識別子を使い、内部 ID を URL に出さない。
- 日時は ISO 8601 文字列で UTC 保存し、表示時に Asia/Tokyo へ変換する。
- すべての主要テーブルに `created_at` / `updated_at` を持つ。
- 削除は原則 **論理削除**（`deleted_at`）。物理削除はゴミ箱からの
  完全削除と、期限切れキャッシュの掃除のみ。
- 列挙値（status 等）は DB の enum または CHECK 制約で固定し、
  アプリ側の型と一致させる。値の追加はマイグレーションで行う。
- 用語対応: お知らせ = `news_posts`、Qiita 記事キャッシュ =
  `external_articles`、サービス = `services`、自己紹介 = `profile`、
  SNS リンク = `social_links`、メディア = `media`。

## 2. ER 図（概要）

```mermaid
erDiagram
  users ||--o{ audit_logs : "操作する"
  users ||--o{ news_posts : "作成する"
  news_posts ||--o{ content_revisions : "履歴を持つ"
  profile ||--o{ content_revisions : "履歴を持つ"
  media ||--o{ news_posts : "カバー画像"
  media ||--o| profile : "アイコン"
  services ||--o{ service_status_events : "状態変化"
  services ||--o{ service_checks : "チェック結果"
```

## 3. テーブル定義

### 3.1 `users`（管理者）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| oidc_issuer | text | OIDC の `iss`。`oidc_subject` と複合 UNIQUE |
| oidc_subject | text | OIDC の `sub`。許可リスト照合の第一キー（`iss` と組で一意） |
| email | text | nullable。IdP の検証済みメール（`email_verified` の場合のみ保存・照合に使う） |
| display_name | text | |
| role | enum(`admin`) | 将来 `editor` 等を追加可能な形にしておく |
| last_login_at | timestamptz | nullable |
| created_at / updated_at | timestamptz | |

認証情報（パスワード）は持たない（OIDC 前提、Q-04 確定、ADR-0003 / 0005）。
第一 IdP は Discord で、その場合 `oidc_issuer = https://discord.com`、
`oidc_subject` は Discord のユーザー ID（ID トークンの `sub`）。
同一人物でも IdP（issuer）が変われば `sub` は別物として扱い、
検証済みメールによる自動アカウント統合はしない。
許可リストは環境変数（`ADMIN_OIDC_SUBJECTS` は `iss|sub` の
カンマ区切り、`ADMIN_OIDC_EMAILS` は補助）を
正とし、許可されたユーザーの初回ログイン時に本テーブルへ upsert する。
セッションは署名付き Cookie（HS256、7日）で保持する。

### 3.2 `news_posts`（お知らせ）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| slug | text | UNIQUE（論理削除済み含め再利用しない）。`^[a-z0-9]+(-[a-z0-9]+)*$` |
| title | text | 必須、最大 120 文字目安 |
| summary | text | 一覧・OGP 用要約。空なら本文冒頭から自動生成 |
| body_markdown | text | 必須。本文の正は Markdown |
| cover_media_id | uuid | FK → media、nullable |
| status | enum(`draft`,`published`,`scheduled`,`archived`) | 既定 `draft` |
| published_at | timestamptz | 公開 / 予約公開日時。`published` / `scheduled` では必須 |
| is_pinned | boolean | 既定 false |
| tags | text[] | 自由入力タグ（Q-07）。将来正規化可能 |
| author_id | uuid | FK → users |
| deleted_at | timestamptz | nullable（論理削除） |
| created_at / updated_at | timestamptz | |

整合性ルール:

- 公開条件は `status = published AND published_at <= now() AND deleted_at IS NULL`。
  予約公開は、時刻が来たら表示上自動で公開扱いにするか、
  定期処理で `published` に遷移させる（実装時にどちらかへ統一し flows.md に明記）。
- slug 変更時は `news_slug_redirects`（旧 slug → 投稿 ID）に記録し 301 する。

### 3.3 `content_revisions`（編集履歴）

お知らせと自己紹介の変更履歴。保存のたびにスナップショットを残す。

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| target_type | enum(`news_post`,`profile`) | |
| target_id | uuid | 対象の ID（ポリモーフィック。FK は張らずアプリで整合を担保） |
| snapshot | jsonb | 変更後の主要フィールド一式 |
| edited_by | uuid | FK → users |
| created_at | timestamptz | |

- 復元は「過去スナップショットを現在値へ適用し、新しい履歴として記録」する
  （履歴自体は消さない）。
- 保持件数は無制限を基本とし、容量が問題になったら古い履歴の
  間引き方針を ADR で決める。

### 3.4 `external_articles`（Qiita 記事キャッシュ）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| provider | enum(`qiita`) | 将来 `zenn` 等を追加 |
| external_id | text | Qiita の記事 ID。`(provider, external_id)` UNIQUE |
| title | text | |
| url | text | Qiita 記事 URL |
| tags | text[] | |
| likes_count / stocks_count | integer | 取得時点の値 |
| published_at / external_updated_at | timestamptz | Qiita 側の投稿 / 更新日時 |
| is_hidden | boolean | 管理者による非表示（FR-QIITA-06） |
| is_pinned | boolean | 同上 |
| fetched_at | timestamptz | 最終同期で確認できた時刻 |
| created_at / updated_at | timestamptz | |

- 同期は upsert。Qiita 側で削除された記事は、同期時に見つからなければ
  `fetched_at` が古いまま残るため、一定期間（目安 30 日）確認できない
  記事は一覧から外す（即削除しない。誤判定で消えるのを防ぐ）。
- 本文は保存しない（転載回避と容量のため）。要約が必要になったら
  取得可否を再検討する。

### 3.5 `sync_runs`（外部同期の実行記録）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| provider | enum(`qiita`) | |
| trigger | enum(`cron`,`manual`) | |
| status | enum(`success`,`failure`) | |
| item_count | integer | nullable |
| error_message | text | nullable。秘密情報は書かない |
| started_at / finished_at | timestamptz | |

### 3.6 `services`（監視対象サービス）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| slug | text | UNIQUE。URL / API 用識別子 |
| name | text | 表示名 |
| description | text | nullable |
| url | text | 利用者向け URL。nullable |
| check_url | text | ヘルスチェック先。nullable（手動のみ運用可） |
| check_interval_minutes | integer | 既定 5、最小 1 |
| check_timeout_ms | integer | 既定 5000 |
| expected_status_codes | integer[] | 既定 `[200]` |
| manual_status | enum または null | 手動設定。null = 自動判定に従う |
| manual_message | text | 手動設定時の説明文。nullable |
| current_status | enum(`operational`,`degraded`,`partial_outage`,`major_outage`,`maintenance`,`unknown`) | 表示に使う確定状態 |
| status_source | enum(`manual`,`auto`) | 現在の状態の由来 |
| last_checked_at | timestamptz | nullable |
| sort_order | integer | 表示順 |
| is_visible | boolean | 既定 true |
| deleted_at | timestamptz | nullable |
| created_at / updated_at | timestamptz | |

整合性ルール（状態決定の優先順位）:

1. `manual_status` があればそれが `current_status`（手動優先、FR-STATUS-03）。
2. 無ければ直近の自動チェック結果から判定する。
   連続失敗回数で段階を変える（例: 1 回失敗 = `degraded` 候補として様子見、
   3 回連続失敗 = `major_outage`）。閾値は実装時に確定し flows.md に明記。
3. チェック未実施 / `check_url` 無しは `unknown`。

### 3.7 `service_checks`（ヘルスチェック結果）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| service_id | uuid | FK → services |
| ok | boolean | |
| status_code | integer | nullable（接続失敗時） |
| response_ms | integer | nullable |
| error_message | text | nullable |
| checked_at | timestamptz | |

- 稼働率計算（FR-STATUS-07）と障害判定に使う。古い結果は
  集計後に間引く（例: 90 日超は日次集計へ寄せて削除）方針を実装時に決める。

### 3.8 `service_status_events`（状態変化履歴）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| service_id | uuid | FK → services |
| from_status / to_status | enum（3.6 と同じ） | |
| source | enum(`manual`,`auto`) | |
| message | text | nullable。利用者向け説明 |
| created_at | timestamptz | |

`current_status` が変わったときだけ記録する（チェックのたびには書かない）。

### 3.9 `profile`（自己紹介、1 行のみ）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | integer | PK、常に 1（シングルトン） |
| display_name | text | |
| headline | text | 肩書き / 一言。nullable |
| bio_markdown | text | 自己紹介文 |
| avatar_media_id | uuid | FK → media、nullable |
| updated_at | timestamptz | |

### 3.10 `social_links`（SNS リンク）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| platform | text | `x` / `github` / `qiita` / `youtube` / `discord` / `custom` 等。自由入力可 |
| label | text | 表示名（例: `@username`） |
| url | text | `https://` のみ許可 |
| sort_order | integer | 並び替え |
| is_visible | boolean | 既定 true |
| created_at / updated_at | timestamptz | |

- アイコンは `platform` からコード側レジストリで解決し、
  未知の値は汎用アイコンにする（FR-PROFILE-04/05）。

### 3.11 `media`（アップロード画像）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| storage_key | text | UNIQUE。ストレージ上のキー（元画像） |
| original_filename | text | 表示・監査用 |
| mime_type | text | 検証済み MIME |
| size_bytes | integer | |
| width / height | integer | nullable（SVG 等） |
| alt_text | text | nullable |
| variants | jsonb | 派生画像（サイズ / 形式ごとのキー） |
| uploaded_by | uuid | FK → users |
| deleted_at | timestamptz | nullable |
| created_at / updated_at | timestamptz | |

- 使用中判定: `news_posts.cover_media_id`、`profile.avatar_media_id`、
  および本文 Markdown 内の参照。削除時は参照があれば警告する（FR-MEDIA-04）。

### 3.12 `site_settings`（サイト設定、key-value）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| key | text | PK。例: `site_name`, `site_description`, `qiita_user_id`（初期値 `riel-hosiduki`、Q-03 確定）, `ogp_media_id` |
| value | jsonb | 型はアプリ側 zod スキーマで検証 |
| updated_at | timestamptz | |
| updated_by | uuid | FK → users、nullable |

キーの追加はコード側スキーマへの追加とセットで行い、
未知キーは無視する（前方互換）。
初期データ（seed）で `qiita_user_id = "riel-hosiduki"` を投入する。
Qiita アクセストークン等の秘密情報は本テーブルに入れず、
環境変数（Kubernetes Secret）で管理する。

### 3.13 `audit_logs`（監査ログ）

| カラム | 型 | 制約・備考 |
| --- | --- | --- |
| id | uuid | PK |
| actor_id | uuid | FK → users。システム処理は null + `actor_label` |
| actor_label | text | 例: `cron:qiita-sync` |
| action | text | 例: `news.publish`, `service.manual_status`, `profile.update` |
| target_type / target_id | text | 対象 |
| detail | jsonb | 変更概要（秘密情報・本文全文は書かない） |
| created_at | timestamptz | |

## 4. インデックス方針（初期）

- `news_posts(status, published_at DESC)`、`(slug)` UNIQUE
- `external_articles(provider, published_at DESC)`
- `service_checks(service_id, checked_at DESC)`
- `service_status_events(service_id, created_at DESC)`
- `content_revisions(target_type, target_id, created_at DESC)`
- `audit_logs(created_at DESC)`

規模が小さいため過剰に張らず、遅くなったクエリから追加する。
