import { promises as fs } from "node:fs";
import path from "node:path";
import { readStore, uploadsDir } from "@/lib/store";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await readStore();
  const media = store.media.find((m) => m.id === id && !m.deletedAt);
  if (!media) return new Response("Not Found", { status: 404 });
  try {
    const data = await fs.readFile(path.join(uploadsDir(), path.basename(media.storageKey)));
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": media.mimeType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch {
    return new Response("Not Found", { status: 404 });
  }
}
