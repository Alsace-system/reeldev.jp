import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify, createRemoteJWKSet } from "jose";
import { audit, newId, nowIso, updateStore } from "./store";
import type { User } from "./types";

/**
 * OIDC Authorization Code + PKCE login (ADR-0003 / 0005).
 * Discord is the first provider; a generic OIDC provider can be added with
 * OIDC_ISSUER / OIDC_CLIENT_ID / OIDC_CLIENT_SECRET. Access is controlled by
 * the ADMIN_OIDC_SUBJECTS (iss|sub) / ADMIN_OIDC_EMAILS allowlists.
 */

export interface Provider {
  id: "discord" | "oidc";
  label: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scope: string;
}

export function providers(): Provider[] {
  const list: Provider[] = [];
  if (process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET) {
    list.push({
      id: "discord",
      label: "Discord",
      issuer: "https://discord.com",
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
      scope: "openid identify email",
    });
  }
  if (process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID && process.env.OIDC_CLIENT_SECRET) {
    list.push({
      id: "oidc",
      label: process.env.OIDC_PROVIDER_NAME || "OIDC",
      issuer: process.env.OIDC_ISSUER.replace(/\/$/, ""),
      clientId: process.env.OIDC_CLIENT_ID,
      clientSecret: process.env.OIDC_CLIENT_SECRET,
      scope: "openid profile email",
    });
  }
  return list;
}

export function devLoginEnabled(): boolean {
  return process.env.AUTH_DEV_LOGIN === "1" && process.env.NODE_ENV !== "production";
}

export function siteUrl(req?: Request): string {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  if (req) return new URL(req.url).origin;
  return "http://localhost:3000";
}

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is required in production");
    return new TextEncoder().encode("dev-only-insecure-secret-change-me");
  }
  return new TextEncoder().encode(secret);
}

export interface Session {
  userId: string;
  displayName: string;
  issuer: string;
  subject: string;
}

const SESSION_COOKIE = "reeldev_session";

export async function createSessionCookie(user: User): Promise<string> {
  const token = await new SignJWT({
    name: user.displayName,
    oidcIss: user.oidcIssuer,
    oidcSub: user.oidcSubject,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey());
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secure}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

async function verifySessionToken(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub) return null;
    return {
      userId: payload.sub,
      displayName: typeof payload.name === "string" ? payload.name : "",
      issuer: typeof payload.oidcIss === "string" ? payload.oidcIss : "",
      subject: typeof payload.oidcSub === "string" ? payload.oidcSub : "",
    };
  } catch {
    return null;
  }
}

/** Session from the current server-component / server-action request. */
export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value);
}

/** Session from an API route Request. */
export async function getSessionFromRequest(req: Request): Promise<Session | null> {
  const header = req.headers.get("cookie") ?? "";
  const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(header);
  return verifySessionToken(match?.[1]);
}

export function isAllowed(issuer: string, subject: string, email: string | null, emailVerified: boolean): boolean {
  const subjects = (process.env.ADMIN_OIDC_SUBJECTS ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  if (subjects.includes(`${issuer}|${subject}`)) return true;
  if (email && emailVerified) {
    const emails = (process.env.ADMIN_OIDC_EMAILS ?? "")
      .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (emails.includes(email.toLowerCase())) return true;
  }
  return false;
}

interface Discovery {
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri?: string;
  userinfo_endpoint?: string;
  issuer: string;
}

const discoveryCache = new Map<string, { doc: Discovery; fetchedAt: number }>();

export async function discover(issuer: string): Promise<Discovery> {
  const cached = discoveryCache.get(issuer);
  if (cached && Date.now() - cached.fetchedAt < 3600_000) return cached.doc;
  const res = await fetch(`${issuer}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`OIDC discovery failed: ${res.status}`);
  const doc = (await res.json()) as Discovery;
  discoveryCache.set(issuer, { doc, fetchedAt: Date.now() });
  return doc;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

export async function buildAuthorizeUrl(provider: Provider, req: Request): Promise<{ url: string; cookies: string[] }> {
  const doc = await discover(provider.issuer);
  const state = b64url(randomBytes(24));
  const nonce = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const params = new URLSearchParams({
    response_type: "code",
    client_id: provider.clientId,
    redirect_uri: `${siteUrl(req)}/api/auth/callback/${provider.id}`,
    scope: provider.scope,
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const mk = (name: string, value: string) =>
    `${name}=${value}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=600${secure}`;
  return {
    url: `${doc.authorization_endpoint}?${params.toString()}`,
    cookies: [
      mk("oidc_state", state),
      mk("oidc_nonce", nonce),
      mk("oidc_verifier", verifier),
      mk("oidc_provider", provider.id),
    ],
  };
}

export interface Identity {
  issuer: string;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string;
}

export async function exchangeCode(
  provider: Provider,
  req: Request,
  code: string,
  verifier: string,
  nonce: string,
): Promise<Identity> {
  const doc = await discover(provider.issuer);
  const res = await fetch(doc.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${siteUrl(req)}/api/auth/callback/${provider.id}`,
      client_id: provider.clientId,
      client_secret: provider.clientSecret,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status}`);
  const tokens = (await res.json()) as { id_token?: string; access_token?: string };

  if (tokens.id_token) {
    if (!doc.jwks_uri) throw new Error("IdP discovery has no jwks_uri");
    const { payload } = await jwtVerify(tokens.id_token, createRemoteJWKSet(new URL(doc.jwks_uri)), {
      issuer: doc.issuer,
      audience: provider.clientId,
    });
    if (payload.nonce !== nonce) throw new Error("nonce mismatch");
    if (!payload.sub) throw new Error("id_token has no sub");
    return {
      issuer: doc.issuer,
      subject: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
      emailVerified: payload.email_verified === true,
      displayName:
        (typeof payload.name === "string" && payload.name) ||
        (typeof payload.preferred_username === "string" && payload.preferred_username) ||
        "admin",
    };
  }

  // Discord fallback (flows.md section 6): OAuth2 identify/email + /users/@me,
  // normalized to iss=https://discord.com, sub=Discord user id.
  if (provider.id === "discord" && tokens.access_token) {
    const me = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!me.ok) throw new Error(`Discord /users/@me failed: ${me.status}`);
    const user = (await me.json()) as {
      id: string; username?: string; global_name?: string; email?: string; verified?: boolean;
    };
    return {
      issuer: "https://discord.com",
      subject: user.id,
      email: user.email ?? null,
      emailVerified: user.verified === true,
      displayName: user.global_name || user.username || "admin",
    };
  }
  throw new Error("IdP did not return an id_token");
}

export async function upsertAdminUser(identity: Identity): Promise<User> {
  return updateStore((store) => {
    const now = nowIso();
    let user = store.users.find(
      (u) => u.oidcIssuer === identity.issuer && u.oidcSubject === identity.subject,
    );
    if (!user) {
      user = {
        id: newId(),
        oidcIssuer: identity.issuer,
        oidcSubject: identity.subject,
        email: identity.emailVerified ? identity.email : null,
        displayName: identity.displayName,
        role: "admin",
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      store.users.push(user);
    } else {
      user.displayName = identity.displayName;
      if (identity.emailVerified) user.email = identity.email;
      user.lastLoginAt = now;
      user.updatedAt = now;
    }
    audit(store, user.id, identity.displayName, "auth.login", "users", user.id, identity.issuer);
    return user;
  });
}
