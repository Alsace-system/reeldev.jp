import {
  createSessionCookie, exchangeCode, isAllowed, providers, upsertAdminUser,
} from "@/lib/auth";

function cookieValue(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") ?? "";
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(header);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  const provider = providers().find((p) => p.id === id);
  const url = new URL(req.url);
  const fail = (reason: string) => Response.redirect(new URL(`/login?error=${reason}`, req.url), 302);
  if (!provider) return fail("provider");
  if (url.searchParams.get("error")) return fail("idp");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const verifier = cookieValue(req, "oidc_verifier");
  const nonce = cookieValue(req, "oidc_nonce");
  if (!code || !state || state !== cookieValue(req, "oidc_state") || !verifier || !nonce) {
    return fail("state");
  }
  try {
    const identity = await exchangeCode(provider, req, code, verifier, nonce);
    if (!isAllowed(identity.issuer, identity.subject, identity.email, identity.emailVerified)) {
      console.warn(`OIDC login denied for ${identity.issuer}|${identity.subject}`);
      return fail("forbidden");
    }
    const user = await upsertAdminUser(identity);
    const headers = new Headers({ Location: new URL("/admin", req.url).toString() });
    headers.append("Set-Cookie", await createSessionCookie(user));
    for (const name of ["oidc_state", "oidc_nonce", "oidc_verifier", "oidc_provider"]) {
      headers.append("Set-Cookie", `${name}=; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=0`);
    }
    return new Response(null, { status: 302, headers });
  } catch (err) {
    console.error("OIDC callback failed", err);
    return fail("exchange");
  }
}
