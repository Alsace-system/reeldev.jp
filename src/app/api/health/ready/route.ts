import { readStore } from "@/lib/store";

export async function GET() {
  try {
    await readStore();
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "error" }, { status: 503 });
  }
}
