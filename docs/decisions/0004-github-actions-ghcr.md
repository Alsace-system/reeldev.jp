# ADR-0004: ビルドは GitHub Actions、イメージは GHCR とする

- 状態: 決定（Accepted）
- 日付: 2026-12-15
- 関連: [../architecture.md](../architecture.md) 5.1 / 5.5 節 /
  [../requirements.md](../requirements.md) Q-01 / Q-11 /
  [0002-kubernetes-hosting.md](0002-kubernetes-hosting.md)
  （CI / レジストリに関する部分を具体化する）

## 背景

v0.2.0 では CI に GitHub Actions を挙げつつ、イメージの push 先は
「GHCR 等」と未確定だった。2026-12-15 に、イメージは GHCR、
ビルドは GitHub Actions とすることが確定した。

## 決定

- コンテナイメージは **GHCR** の
  `ghcr.io/alsace-system/reeldev.jp` に置く。
- ビルド / push は **GitHub Actions** が行う。
  - PR と `dev` への push で check（lint / 型 / テスト / ビルド）を実行。
  - イメージの build / push は `dev` への push、バージョンタグ、
    手動実行のときだけ行い、PR では push しない。
  - push 認証は `GITHUB_TOKEN`（ジョブ権限 `contents: read` +
    `packages: write`）を使い、push 用 PAT は作らない。
  - Action はコミット SHA でピン留めする。
- タグは `sha-<full commit SHA>`（不変、デプロイ / rollback の正）を
  必須とし、補助としてブランチ名 / バージョンタグを付ける。
  `latest` のみに依存しない。
- Kubernetes からの pull は、パッケージが private の間は
  `imagePullSecret`（`read:packages` の classic PAT）を使う。
  public 化するかは Q-11 として基盤構築時に決める。

詳細なワークフロー構成・手順は architecture.md 5.5 節と
flows.md 9 節が正。

## 理由

- リポジトリと同じ GitHub 上で完結し、追加の CI / レジストリ契約や
  長期トークン管理が不要（`GITHUB_TOKEN` は実行ごとに発行される）。
- SHA タグにより、どのコミットのイメージが本番で動いているかと
  rollback 先が一意に決まる。

## 影響・トレードオフ

- GitHub / GHCR 障害時は新規デプロイができない（稼働中 Pod には影響なし）。
- private パッケージの pull 用 PAT はローテーション運用が必要になる。
  public 化すれば不要になるが、イメージ内容が公開される。

## 見直し条件

- GHCR の可視性（Q-11）や費用・制約の前提が変わったとき
- Actions から直接デプロイ（CD）まで行うことにしたとき
  （クラスタ資格情報の扱いを別途 ADR に記録する）
