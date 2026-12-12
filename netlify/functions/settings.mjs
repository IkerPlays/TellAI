// /api/settings  GET -> { instructions }  |  PUT { instructions }  (sesión web)
// Instrucciones personalizadas: se añaden al prompt del sistema en el chat y en /api/call.
import { db } from "../lib/db.mjs";
import { handle, json, readJson, httpErr } from "../lib/http.mjs";
import { requireSameOrigin, requireUser, rateLimit } from "../lib/session.mjs";

export const MAX_INSTRUCTIONS = 1500;

export default handle(async (req) => {
  requireSameOrigin(req);
  const { uid } = await requireUser(req);
  if (req.method === "GET") return json({ instructions: (await db.get(`userSettings/${uid}/instructions`)) || "" });
  if (req.method === "PUT") {
    rateLimit(`settings:${uid}`, 20);
    const body = await readJson(req);
    if (typeof body.instructions !== "string") throw httpErr(400, "bad_request", "instructions must be a string");
    const instructions = body.instructions.trim();
    if (instructions.length > MAX_INSTRUCTIONS) throw httpErr(413, "too_large", `Max ${MAX_INSTRUCTIONS} characters`);
    await db.put(`userSettings/${uid}/instructions`, instructions || null);
    return json({ instructions });
  }
  throw httpErr(405, "bad_request", "Method not allowed");
});

export const config = { path: "/api/settings" };
