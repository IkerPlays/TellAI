// GET /api/models  ->  { chat: [{id, name, reasoning, default}], default, stt, tts }   (público)
import { handle, json, httpErr } from "../lib/http.mjs";
import { publicModels } from "../lib/models.mjs";

export default handle(async (req) => {
  if (req.method !== "GET") throw httpErr(405, "bad_request", "Use GET");
  return json(publicModels(), 200, { "cache-control": "public, max-age=300" });
});

export const config = { path: "/api/models" };
