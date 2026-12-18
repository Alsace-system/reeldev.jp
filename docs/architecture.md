# アーキテクチャ

- バージョン: v0.4.0
- 最終更新: 2026-12-18
- 状態: 実装済み（ADR-0001〜0006。永続化はファイルストア、ADR-0006）
- 関連: [requirements.md](requirements.md) / [api.md](api.md) /
  [data-model.md](data-model.md) / [flows.md](flows.md)

## 1. 技術スタック（提案）

「シンプルな見た目 + 管理画面 + 外部連携」を 1 リポジトリで無理なく
回すため、フルスタックのモノリス構成を第一候補とする。

| 層 | 採用案 | 理由 |
| --- | --- | --- |
| フレームワーク | Next.js（App Router）+ TypeScript strict | 公開ページの SSR/ISR、管理画面、API（Route Handlers）を 1 アプリで完結。SEO と表示速度に強い |
| UI | 素の CSS（`globals.css`）+ 最小限の自作コンポーネント | シンプルなデザインを素早く一貫させる。重い UI ライブラリは入れない（ADR-0006） |
| DB | ファイルストア（`DATA_DIR/store.json` + 画像、PVC） | 個人サイト規模では DB 運用が過剰。単一レプリカ前提、将来 PostgreSQL へ移行可能な境界（ADR-0006） |
| ORM | なし（`src/lib/store.ts` が永続化境界） | 型（`types.ts`）が data-model.md と1対1対応。PostgreSQL 移行時に Prisma を導入する想定 |
| 認証 | 自前 OIDC 実装（`jose` で JWKS 検証）+ Discord（第一 IdP）+ 汎用 OIDC（Authorization Code + PKCE、Discovery、許可リスト方式） | パスワードを自前保管しない。Discord に限定せず IdP を併設・差し替え可能（Q-04、ADR-0003 / 0005 / 0006） |
| 画像保存 | PVC 上の `DATA_DIR/uploads/`（開発はローカル） | Pod の再作成で消えない保存先を必須とする。S3 互換への移行は将来（ADR-0006） |
| 画像処理 | 未実装（CSS の object-fit 等で吸収） | 派生生成（sharp 等）は将来候補（FR-MEDIA-03 は Should） |
| Markdown | 安全なサブセットの自前描画 | お知らせ・自己紹介本文。生 HTML は常にエスケープ、リンクは https/mailto/相対のみ |
| バリデーション | API / アクション内の明示チェック | 入力検証を各境界で実施（ADR-0006） |
| 定期実行 | Kubernetes CronJob から内部 API を叩く（開発時は手動 / 外部 cron でも可） | Qiita 同期（1 時間ごと）、ヘルスチェック（5 分ごと）。アプリ内タイマーに依存しない |
| テスト | Vitest（Markdown・公開条件・API・メディア検証） | 公開・投稿・権限の壊れを防ぐ。E2E（Playwright）は将来候補 |
| CI / ビルド | **GitHub Actions**（lint / 型 / テスト / ビルド / Docker イメージ build・push） | PR と `dev` への push で実行。イメージは **GHCR**（`ghcr.io/alsace-system/reeldev.jp`）へ commit SHA タグで push（PR では push しない。ADR-0004） |

バージョンは実装開始時点の安定版を `package.json` と lockfile で固定し、
むやみに上げない。上げるときは CHANGELOG に理由を残す。

### 代替案と不採用理由（要約、詳細は ADR-0001）

- **Astro + 別 API サーバー**: 公開ページは軽いが、管理画面と API が
  別構成になり、個人運用では保守対象が増える。
- **WordPress 等 CMS**: 投稿は楽だが、Qiita 同期・ステータス監視の
  カスタム要件と、コードとしての整合性管理（本ドキュメント方針）に合わない。
- **静的サイト + Git 管理（headless）**: お知らせ投稿のたびに
  コミット / ビルドが要り、「管理画面から更新」要件と合わない。
- **フロント / バック分離（React + Hono 等）**: 拡張性は高いが、
  この規模では過剰。API 契約（api.md）を分けてあるので将来分離は可能。

## 2. システム構成

```mermaid
flowchart LR
  Visitor[訪問者] -->|HTTPS| App[Next.js アプリ<br/>公開ページ / 管理画面 / API]
  Admin[管理者] -->|HTTPS| App
  App -->|OIDC: Authorization Code + PKCE| IdP[Discord（第一 IdP）<br/>+ 汎用 OIDC 併設可]
  App --> DB[(PostgreSQL)]
  App --> Storage[(画像ストレージ<br/>S3互換 or ボリューム)]
  Scheduler[Kubernetes CronJob] -->|内部API + シークレット| App
  App -->|記事取得| Qiita[Qiita API v2]
  App -->|ヘルスチェック| Services[監視対象サービス群]
```

- アプリは 1 プロセス（コンテナ）で公開・管理・API・定期処理の
  入口を担う。スケールが必要になったら、まず公開ページの
  キャッシュ強化、次にワーカー分離を検討する。
- 定期実行は「Kubernetes CronJob が内部 API を叩く」方式を基本とし、
  アプリ内タイマーに依存しない（再起動・複数インスタンスで二重実行しない）。
  内部 API は共有シークレットで保護し、公開 API とは分ける（api.md 参照）。

## 3. ディレクトリ構成（実装時の案）

```
.
├── docs/                  # 本ドキュメント一式
├── .github/workflows/     # GitHub Actions（ci.yml: check / image.yml: GHCR push）
├── Dockerfile             # マルチステージ、non-root 実行
├── deploy/
│   └── helm/reeldev/      # Helm チャート（Deployment/Service/Ingress/
│                          #  ConfigMap/CronJob/probe 等。Secret の実値は含めない）
├── prisma/
│   ├── schema.prisma      # data-model.md と対応。変更時は両方更新
│   └── migrations/
├── public/                # 静的ファイル（favicon 等）
├── src/
│   ├── app/
│   │   ├── (public)/      # /, /news, /articles, /status, /about
│   │   ├── admin/         # 管理画面
│   │   └── api/v1/        # API（api.md が契約）
│   ├── features/          # 機能単位のモジュール（下記）
│   │   ├── news/
│   │   ├── articles/      # Qiita 同期（将来 Zenn 等を追加）
│   │   ├── status/
│   │   ├── profile/
│   │   └── media/
│   ├── lib/               # DB、認証、ストレージ、共通ユーティリティ
│   └── components/        # 共通 UI
└── tests/
```

### 拡張性のための境界ルール

1. **機能モジュール単位**: 各 `features/<name>/` に、その機能の
   ドメインロジック（取得・更新・検証）を閉じ込める。
   ページと API ルートは薄く保ち、ロジックを直接書かない。
2. **外部連携はプロバイダ抽象化**:
   記事連携は `ArticleProvider` インターフェース
   （`fetchItems(): Promise<ExternalArticle[]>`）の背後に置く。
   Qiita はその実装 1 つ目で、Zenn / note 追加時は実装を足すだけにする。
   同様にステータスのチェック方式（HTTP / 手動のみ / 将来 TCP 等）も
   チェッカーとして差し替え可能にする。
3. **SNS はデータ駆動**: サービス種別は DB の値 + アイコン対応表
   （コード側レジストリ）で扱い、未知の種別は汎用アイコンに
   フォールバックする。SNS 追加でコード変更を必須にしない（FR-PROFILE-05）。
4. **API はバージョン付き**（`/api/v1`）。破壊的変更は v2 を切り、
   v1 は一定期間併存させる。公開ページは原則サーバー内取得を使い、
   公開 API は外部利用・将来の分離に備えた契約として維持する。
5. **設定は DB + 環境変数の二層**:
   本人が変えるもの（サイト名、Qiita ID 等）は DB のサイト設定、
   秘密情報・インフラ依存（DB 接続、OAuth シークレット等）は環境変数。
   混ぜない。

## 4. 環境変数（名前のみ。値はリポジトリに入れない）

| 変数 | 用途 |
| --- | --- |
| `DATA_DIR` | データ保存先（`store.json` + `uploads/`。既定 `./data`、本番 `/data`） |
| `AUTH_SECRET` | セッション署名 |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Discord アプリの資格情報（第一 IdP。issuer は `https://discord.com` 固定、secret は Secret 管理） |
| `OIDC_ISSUER` | 追加する汎用 OIDC の issuer URL（任意。Discovery の起点。例: `https://idp.example.com/realms/...`） |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | 汎用 OIDC クライアント資格情報（任意、Secret 管理）。`OIDC_ISSUER` とセットで有効化 |
| `ADMIN_OIDC_SUBJECTS` | 管理を許可する主体（`iss|sub` をカンマ区切り。例: `https://discord.com|<Discord ユーザーID>`。複数 IdP 分を列挙できる） |
| `ADMIN_OIDC_EMAILS` | 管理を許可する検証済みメールアドレス（任意、カンマ区切り） |
| `QIITA_ACCESS_TOKEN` | Qiita API トークン（任意。無ければ未認証 60 回/時） |
| `STORAGE_*` | 画像ストレージ接続（エンドポイント、バケット、キー等） |
| `CRON_SECRET` | 定期実行用内部 API の共有シークレット |
| `SITE_URL` | canonical / OGP 用の公開 URL |

`.env.example` に名前と説明だけを置き、実値は各環境で設定する。
Kubernetes では非秘密の設定を ConfigMap、秘密情報（`DATABASE_URL`、
`AUTH_SECRET`、`DISCORD_CLIENT_SECRET`、`OIDC_CLIENT_SECRET`、`QIITA_ACCESS_TOKEN`、
`CRON_SECRET`、ストレージキー等）を Secret で注入する。
Secret の実値はリポジトリに入れず、External Secrets / Sealed Secrets
等の仕組みを使う場合も、平文が Git に残らない方式に限る。
Qiita ユーザー ID の初期値は `riel-hosiduki`（Q-03 確定）で、
環境変数ではなく DB のサイト設定（seed）で持つ。

## 5. デプロイ（Q-01 確定: Kubernetes）

ホスティングは **Kubernetes** とする（ADR-0002）。アプリは Docker
コンテナ化し、Helm チャート（`deploy/helm/reeldev/`）をデプロイの正とする。
生マニフェストで運用する場合は Helm テンプレートとの二重管理を避け、
どちらか一方に統一する（基盤構築時に確定し本書へ追記）。

### 5.1 コンテナイメージ

- `Dockerfile` はマルチステージ（依存取得 / ビルド / 実行）で、
  実行イメージは最小構成・**non-root ユーザー**で起動する。
- イメージは **GHCR** の `ghcr.io/alsace-system/reeldev.jp` とする
  （ADR-0004）。タグは commit SHA（`sha-<full SHA>`、不変）を正とし、
  補助としてブランチタグ（`dev`）を付ける。`latest` のみに依存しない。
- build / push は **GitHub Actions** が行う。push 認証は
  `GITHUB_TOKEN`（ジョブに `packages: write` を明示）を使い、
  push 用 PAT は作らない。
- GHCR パッケージが private の間は、Kubernetes 側に
  `imagePullSecret`（`read:packages` の classic PAT）が必要。
  public 化するかは Q-11 で基盤構築時に決める。
- アプリは設定を環境変数からのみ読み、イメージ内に環境固有値や
  秘密情報を焼き込まない（同一イメージを全環境で使う）。

### 5.2 Kubernetes リソース構成（案）

| リソース | 用途・要点 |
| --- | --- |
| Deployment | アプリ Pod。`replicas` は当面 1〜2。`resources.requests/limits` を設定。rolling update で無停止更新 |
| Service | ClusterIP。Ingress から参照 |
| Ingress | `reeldev.jp` の HTTPS 終端。TLS 証明書は cert-manager 等で自動更新（方式はクラスタ事情に合わせ基盤構築時に確定） |
| ConfigMap | 非秘密の設定（`SITE_URL`、Discord / OIDC client ID、OIDC issuer 等） |
| Secret | 秘密情報（DB 接続、Discord / OIDC client secret、Qiita トークン、cron シークレット、GHCR pull 用資格情報等）。実値は Git に入れない |
| CronJob | Qiita 同期（1 時間ごと）、ヘルスチェック（5 分ごと）、バックアップ。内部 API を `CRON_SECRET` 付きで叩くか、専用ジョブとして実行する |
| Job（migration） | デプロイ時の DB マイグレーション。アプリ起動と競合しないよう、Helm hook / init ではなく明示的な Job として順序を制御する |
| PVC / 外部ストレージ | 画像保存。S3 互換オブジェクトストレージを第一候補とし、PVC を使う場合は ReadWriteMany 可否とバックアップ方式を確認する |
| PostgreSQL | クラスタ内 StatefulSet + PVC、または外部マネージド DB。どちらでも `DATABASE_URL` で接続し、アプリ側は区別しない |

- Namespace は本番用に分離し、ServiceAccount は最小権限にする
  （アプリ Pod に Kubernetes API 権限は原則不要）。
- 必要に応じて NetworkPolicy で Pod 間・外部への通信を制限する
  （Qiita API、監視対象、IdP、DB、ストレージへの egress のみ許可）。
- PodDisruptionBudget / HPA は規模が要るときに追加する（当面任意）。

### 5.3 ヘルスチェック（probe）

- `GET /api/health/live`（liveness）: プロセスが生きているかだけを返す。
  DB 等の依存先障害で再起動ループにならないよう、依存先チェックは含めない。
- `GET /api/health/ready`（readiness）: DB 接続など、リクエストを
  受けられる状態かを返す。失敗時は Service の振り分け先から外れる。
- どちらも認証不要だが、内部情報（バージョン詳細・接続先等）は返さない。
- probe の間隔・閾値は Helm values で調整可能にする。

### 5.4 永続化・バックアップ

- DB: CronJob で定期 `pg_dump`（またはマネージド DB の自動バックアップ）
  し、**クラスタ外**のオブジェクトストレージへ保存する。保持期間と
  世代数を決め、リストア手順を運用ドキュメントに残して定期検証する。
- 画像: オブジェクトストレージのバージョニング / レプリケーション、
  または PVC のスナップショット + 外部コピーで保全する。
- Kubernetes マニフェスト / Helm values（秘密情報を除く）は Git 管理し、
  クラスタ再構築時に再現できる状態を保つ。

### 5.5 CI / CD フロー（GitHub Actions + GHCR）

ビルドは **GitHub Actions**、イメージ保管は **GHCR** とする（ADR-0004）。

ワークフロー構成（実装時の案）:

| ワークフロー | トリガー | 内容 |
| --- | --- | --- |
| `.github/workflows/ci.yml` | PR、`dev` への push | lint / 型チェック / テスト / アプリビルド（check ジョブ） |
| `.github/workflows/image.yml` | `dev` への push、バージョンタグ（`v*`）、手動実行 | check 通過後に Docker イメージを build し GHCR へ push |

- PR ではイメージを push しない（build の成否確認まで。fork PR に
  `packages: write` を渡さないため）。
- image ジョブの権限は最小化する: `contents: read` +
  `packages: write`。ログインは `docker/login-action`
  （registry `ghcr.io`、username `github.actor`、password
  `secrets.GITHUB_TOKEN`）、build / push は
  `docker/build-push-action`、タグ生成は `docker/metadata-action`
  を第一候補とし、Action はメジャーバージョンで指定し、Dependabot で週次更新する（SHA ピン留めは将来検討）。
- タグ: `sha-<full commit SHA>`（デプロイ・rollback の正）、
  ブランチ名（`dev`）、タグ push 時はバージョンタグ。
  レイヤーキャッシュは Actions キャッシュ（`type=gha`）を使う。
- 同一ブランチの古い実行は `concurrency` でキャンセルしてよい
  （イメージ push 済みの SHA タグは不変なので影響しない）。

デプロイ手順:

1. `dev` ブランチで開発し、GitHub Actions の check を通す。
2. `dev` への push でイメージが GHCR に `sha-<SHA>` タグで push される。
3. デプロイは Helm upgrade（`image.tag=sha-<SHA>` 差し替え）で行う。
   GitOps（Argo CD / Flux 等）を導入するかは基盤構築時に決める。
   Actions から直接クラスタへデプロイする場合は、クラスタ資格情報を
   Actions Secret に置く範囲と権限を最小化し、別途 ADR に記録する。
4. DB マイグレーション Job を実行してから（または後方互換を保って）
   新 Pod へ切り替える。カラム削除等の破壊的変更は 2 段階で行う。
5. デプロイ後にトップ・お知らせ・ステータス・管理ログイン（Discord）を
   確認する。問題があれば直前の `sha-` タグへ rollback する
   （DB は前方互換を前提とする）。

ブランチ戦略の詳細（公開用ブランチ / タグの扱い）は実装開始時に
決め、ここに追記する。

## 6. 整合性チェックリスト（変更時）

- [ ] 要件を変えたら requirements.md の要件 ID と受入条件を更新したか
- [ ] テーブル / カラムを変えたら data-model.md と Prisma スキーマ、
      マイグレーションを揃えたか
- [ ] エンドポイント / 入出力を変えたら api.md を更新したか
      （破壊的変更ならバージョン方針を確認）
- [ ] 処理の流れが変わったら flows.md を更新したか
- [ ] CHANGELOG.md に履歴を残したか。大きな判断は ADR を書いたか
- [ ] 環境変数 / Secret / ConfigMap を変えたら本書 4 節と Helm values、
      `.env.example` を揃えたか（秘密情報の実値を Git に入れていないか）
