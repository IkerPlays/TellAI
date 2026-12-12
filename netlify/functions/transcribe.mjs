// POST /api/transcribe  (solo web)  body: audio crudo (Content-Type: audio/*)  -> { text }
import { checkSameOrigin, transcribe, json, handle, err } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") return err(405, "Usa POST");
  const denied = checkSameOrigin(req);
  if (denied) return denied;
  const text = await transcribe(await req.arrayBuffer(), req.headers.get("content-type") || "audio/webm");
  return json({ text });
});

export const config = { path: "/api/transcribe" };
