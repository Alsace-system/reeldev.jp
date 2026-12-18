# ADR-0005: OIDC の第一 IdP は Discord とし、汎用 OIDC を併設可能にする

- 状態: 決定（Accepted）
- 日付: 2026-12-15
- 関連: [../requirements.md](../requirements.md) Q-04 /
  [../architecture.md](../architecture.md) / [../api.md](../api.md) /
  [../data-model.md](../data-model.md) / [../flows.md](../flows.md) 6 節 /
  [0003-oidc-authentication.md](0003-oidc-authentication.md)
  （IdP 未指定だった部分を具体化する）

## 背景

ADR-0003 でログイン方式を OIDC と決めたが、IdP の具体名は未指定だった。
2026-12-15 に「OIDC には Discord を使うが、これに限定しない」ことが
確定した。

Discord 公式ドキュメントと Discovery ドキュメント
（`https://discord.com/.well-known/openid-configuration`）を
2026-12-15 に確認したところ、issuer `https://discord.com`、
authorization / token / userinfo エンドポイント、JWKS
（`https://discord.com/api/oauth2/keys`）、ID トークン署名 RS256、
PKCE S256 が広告されていた。

## 決定

- 第一 IdP は **Discord** とする。issuer は `https://discord.com`、
  フローは Authorization Code + PKCE、Discovery でエンドポイントを取得する。
  資格情報は `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`。
  リダイレクト URI は `https://reeldev.jp/api/auth/callback/discord`
  を Discord Developer Portal に登録する。
- Discord に限定しない。汎用 OIDC プロバイダを
  `OIDC_ISSUER` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` の設定追加だけで
  併設・差し替えできるようにし、ログイン画面で選べるようにする。
- 許可リスト `ADMIN_OIDC_SUBJECTS` は `iss|sub` のカンマ区切りとし、
  複数 IdP 分を列挙できる（例: `https://discord.com|<Discord ユーザーID>`）。
  補助の検証済みメール照合（`ADMIN_OIDC_EMAILS`）は ADR-0003 のとおり。
- `users` は `oidc_issuer` + `oidc_subject` で一意とし、同一人物でも
  IdP が違えば別ユーザーとして扱う。検証済みメールによる自動
  アカウント統合はしない。
- ログアウトはアプリセッションの破棄のみとし、Discord 側セッションの
  終了（RP-Initiated Logout）は前提にしない。
- 基盤構築時に、Discord で実際に ID トークンが得られるスコープと
  クレーム（`sub` / `email` / `email_verified`）を検証する。
  制約で ID トークンが得られない場合は、Discord OAuth2
  （`identify` / `email` + `/users/@me`）でユーザー ID を取得し、
  `iss=https://discord.com` / `sub=ユーザーID` に正規化して同じ
  許可リスト・`users` テーブルで扱う（フォールバック）。

## 理由

- 本人が日常的に使う Discord アカウントで管理画面に入れる。
- 汎用 OIDC を併設可能にしておくことで、Discord 障害時の代替や
  将来の IdP 移行が設定変更で済む。

## 影響・トレードオフ

- Discord アプリの登録と、許可リストへ入れる自分の Discord
  ユーザー ID（`sub`）の取得が基盤構築時の作業になる。
- Discord 障害時は Discord 経由のログインができない
  （汎用 OIDC を併設していればそちらで入れる。公開ページには影響なし）。

## 見直し条件

- Discord の OIDC 仕様・スコープ要件が変わったとき
  （フォールバック採用時も含め、本 ADR へ追記する）
- 管理者が増え、IdP ごとの運用が煩雑になったとき
