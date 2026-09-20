// enrich — code, no model. Video items get a real thumbnail as a data URI
// (the select model can't fetch; item.media.thumb is part of the schema).
// A failed thumbnail never fails the run — the card just renders without one.

import type { Digest } from "../lib/digest";

function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export async function enrichThumbnails(digest: Digest): Promise<Digest> {
  for (const it of digest.items) {
    if (!it.media || it.media.kind !== "video" || it.media.thumb) continue;
    const vid = youtubeId(it.media.url ?? "");
    if (!vid) continue;
    for (const q of ["hqdefault", "mqdefault"]) {
      try {
        const res = await fetch(`https://i.ytimg.com/vi/${vid}/${q}.jpg`, {
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 1000) {
            it.media.thumb = `data:image/jpeg;base64,${buf.toString("base64")}`;
            break;
          }
        }
      } catch {
        /* no thumb — fine */
      }
    }
  }
  return digest;
}
