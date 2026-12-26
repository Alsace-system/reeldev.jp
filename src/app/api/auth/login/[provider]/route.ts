import { buildAuthorizeUrl, providers } from "@/lib/auth";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  const provider = providers().find((p) => p.id === id);
  if (!provider) return Response.json({ error: "provider not configured" }, { status: 404 });
  try {
    const { url, cookies } = await buildAuthorizeUrl(provider, req);
    const headers = new Headers({ Location: url });
    for (const c of cookies) headers.append("Set-Cookie", c);
    return new Response(null, { status: 302, headers });
  } catch (err) {
    console.error("OIDC login start failed", err);
    return Response.redirect(new URL("/login?error=idp", req.url), 302);
  }
}
