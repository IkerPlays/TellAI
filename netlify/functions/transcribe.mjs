// POST /api/transcribe  body: audio crudo  ->  { text, model }   ?lang=es opcional (pista de idioma)   (sesión web o Authorization: Bearer tk_...)
import { handle, json, httpErr } from "../lib/http.mjs";
import { requireUserOrKey } from "../lib/session.mjs";
import { transcribe } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");
  await requireUserOrKey(req, "stt", 20);
  const language = new URL(req.url).searchParams.get("lang") || undefined;
  const { text, model } = await transcribe(await req.arrayBuffer(), req.headers.get("content-type") || "audio/webm", { language });
  return json({ text, model });
});

export const config = { path: "/api/transcribe" };
