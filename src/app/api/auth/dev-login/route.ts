import { createSessionCookie, devLoginEnabled, upsertAdminUser } from "@/lib/auth";

export async function POST(req: Request) {
  if (!devLoginEnabled()) return Response.json({ error: "disabled" }, { status: 404 });
  const user = await upsertAdminUser({
    issuer: "dev",
    subject: "dev-admin",
    email: null,
    emailVerified: false,
    displayName: "開発用管理者",
  });
  const headers = new Headers({ Location: new URL("/admin", req.url).toString() });
  headers.append("Set-Cookie", await createSessionCookie(user));
  return new Response(null, { status: 303, headers });
}
