// POST /api/transcribe (web, con sesión)  body: audio crudo  ->  { text }
import { handle, json, httpErr } from "../lib/http.mjs";
import { requireSameOrigin, requireUser, rateLimit } from "../lib/session.mjs";
import { transcribe } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");
  requireSameOrigin(req);
  const { uid } = await requireUser(req);
  rateLimit(`stt:${uid}`, 20);
  const text = await transcribe(await req.arrayBuffer(), req.headers.get("content-type") || "audio/webm");
  return json({ text });
});

export const config = { path: "/api/transcribe" };
