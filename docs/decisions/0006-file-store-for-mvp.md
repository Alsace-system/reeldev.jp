# ADR-0006: MVP の永続化はファイルストア（PVC）、PostgreSQL は将来移行

- 状態: 採用
- 日付: 2026-12-18
- 関連: [architecture.md](../architecture.md) / [data-model.md](../data-model.md) /
  ADR-0001（スタック）/ ADR-0002（Kubernetes）

## 背景

要件定義（v0.3.0）では PostgreSQL + Prisma を提案していた。実装にあたり、
個人サイトの規模（管理者1名、コンテンツ少量、同時書き込みほぼなし）と、
クラスタ側の DB 運用（StatefulSet / バックアップ / マイグレーション Job）の
負担を天秤にかけた。

## 決定

- MVP の永続化は、`DATA_DIR` 配下の JSON ドキュメント1ファイル
  （`store.json`）+ アップロード画像ディレクトリとする。
  書き込みはプロセス内キューで直列化し、一時ファイル + rename で原子的に行う。
- Kubernetes では PVC（ReadWriteOnce）を `/data` にマウントし、
  **レプリカは1固定**、更新戦略は Recreate とする。
- データ構造は data-model.md のテーブル定義に1対1で対応させる
  （`src/lib/types.ts`）。ストレージ形式を知るのは `src/lib/store.ts` のみで、
  ページ・API・ドメインロジックは `readStore` / `updateStore` 経由でしか触れない。
- あわせて実装時の簡素化を記録する:
  - UI は Tailwind ではなく素の CSS（`globals.css`、ダークモードは OS 追従）。
  - 認証は Auth.js ではなく自前 OIDC 実装（Authorization Code + PKCE、
    Discovery、JWKS 検証は `jose`）。Discord の ID トークンが得られない場合は
    OAuth2 + `/users/@me` フォールバック（flows.md 6節）。
  - Markdown は安全なサブセットを自前描画（生 HTML は常にエスケープ）。
  - 画像の派生生成（sharp）は未実装。表示側の CSS（object-fit 等）で吸収する。
  - バリデーションは zod ではなく API / アクション内の明示チェック。

## 影響・トレードオフ

- 利点: DB 運用が不要で、バックアップは PVC のスナップショット /
  `DATA_DIR` のコピーで完結する。ローカル開発も環境変数なしで動く。
- 制約: 水平スケール不可。プロセス障害時の書き込みは rename 前なら
  前の状態が残る（部分書き込みで壊れない）。
- 移行条件: レプリカを増やしたくなったとき、またはコンテンツ量・
  同時編集が増えたとき、`store.ts` の実装を PostgreSQL（Prisma）に
  差し替える。型と data-model.md が対応しているため、移行は
  ストア層 + データ移行スクリプトに閉じる想定。
