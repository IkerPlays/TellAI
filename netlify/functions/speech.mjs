// POST /api/speech  { text, voice?, speed? }  ->  audio/mpeg   (sesión web o Authorization: Bearer tk_...)
import { handle, readJson, httpErr } from "../lib/http.mjs";
import { requireUserOrKey } from "../lib/session.mjs";
import { speech } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");
  await requireUserOrKey(req, "tts", 20);
  const body = await readJson(req);
  const res = await speech(body.text, { voice: body.voice, speed: body.speed });
  return new Response(res.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
});

export const config = { path: "/api/speech" };
