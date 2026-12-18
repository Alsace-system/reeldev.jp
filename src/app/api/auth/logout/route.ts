import { clearSessionCookie } from "@/lib/auth";

export function POST(req: Request) {
  const headers = new Headers({ Location: new URL("/", req.url).toString() });
  headers.append("Set-Cookie", clearSessionCookie());
  return new Response(null, { status: 303, headers });
}
