# ADR-0002: ホスティングは Kubernetes とする

- 状態: 決定（Accepted）
- 日付: 2026-12-15
- 関連: [../architecture.md](../architecture.md) 5 節 /
  [../requirements.md](../requirements.md) Q-01 /
  [0001-stack-and-architecture.md](0001-stack-and-architecture.md)
  （デプロイに関する部分を置き換える）

## 背景

要件定義 v0.1.0 時点ではホスティング先（Q-01）が未決で、
Docker Compose（VPS / 自宅）案と PaaS 案を併記していた。
2026-12-15 に、ホスティングは Kubernetes とすることが確定した。

## 決定

- アプリを Docker コンテナ化し、Kubernetes 上にデプロイする。
- デプロイの正は Helm チャート（`deploy/helm/reeldev/`）とする
  （生マニフェストと二重管理しない。最終形は基盤構築時に確定）。
- 構成要素: Deployment / Service / Ingress（TLS）、ConfigMap（非秘密）、
  Secret（秘密情報。実値は Git に入れない）、CronJob（Qiita 同期・
  ヘルスチェック・バックアップ）、マイグレーション Job。
- ヘルスチェックは liveness（`/api/health/live`）と readiness
  （`/api/health/ready`）を分ける。
- 永続化: DB は PostgreSQL（クラスタ内 StatefulSet + PVC または
  外部マネージド DB）、画像は S3 互換オブジェクトストレージを
  第一候補（代替 PVC）。バックアップはクラスタ外へ保存する。
- CI（GitHub Actions）でイメージを build し、commit SHA タグで
  レジストリへ push する。デプロイは Helm upgrade による
  イメージタグ差し替えとし、rollback は直前タグへ戻す。

詳細な構成・手順は architecture.md 5 節と flows.md 9 節が正。

## 理由

- 既存の Kubernetes 基盤に載せることで、Ingress / TLS / 定期実行
  （CronJob）/ 自己回復（probe・再起動）を基盤側の仕組みで賄える。
- コンテナ化により、開発環境と本番の差異を小さく保てる。
- マニフェスト / Helm values を Git 管理でき、再現性が高い。

## 影響・トレードオフ

- Kubernetes の運用知識とクラスタ自体の保守が前提になる。
- Pod のファイルシステムは揮発性のため、画像・DB は必ず
  永続化先（オブジェクトストレージ / PVC / 外部 DB）に置く。
- Secret 管理（External Secrets / Sealed Secrets 等）と
  証明書自動更新（cert-manager 等）の方式は、クラスタの事情に
  合わせて基盤構築時に確定する。
- 監視対象サービスと同一クラスタに同居する場合、クラスタ障害時に
  ステータスページも落ちる点は requirements.md の注意書きどおり
  （外部監視の併用は Q-05）。

## 見直し条件

- クラスタの提供形態・制約（Ingress 実装、ストレージクラス、
  レジストリ、費用）が判明し、構成の前提が変わったとき
- 運用負荷が個人運用の範囲を超えたとき
