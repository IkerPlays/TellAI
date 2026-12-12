// /api/chats  GET lista | GET /:id mensajes | PATCH /:id {title} | DELETE /:id
import { db } from "../lib/db.mjs";
import { json, handle, readJson, httpErr, CHAT_ID } from "../lib/http.mjs";
import { requireSameOrigin, requireUser } from "../lib/session.mjs";


export default handle(async (req) => {
  requireSameOrigin(req);
  const { uid } = await requireUser(req);
  const id = new URL(req.url).pathname.split("/")[3];
  if (id && !CHAT_ID.test(id)) throw httpErr(400, "bad_request", "Invalid chat id");

  if (!id) {
    if (req.method !== "GET") throw httpErr(405, "bad_request", "Method not allowed");
    const idx = (await db.get(`chatIndex/${uid}`)) || {};
    return json({
      chats: Object.entries(idx).map(([cid, c]) => ({ id: cid, ...c })).sort((a, b) => b.updatedAt - a.updatedAt),
    });
  }

  if (req.method === "GET") {
    const [meta, messages] = await Promise.all([db.get(`chatIndex/${uid}/${id}`), db.get(`chatData/${uid}/${id}`)]);
    if (!meta) throw httpErr(404, "not_found", "Chat not found");
    return json({ id, title: meta.title, model: meta.model || null, messages: messages || [] });
  }

  if (req.method === "PATCH") {
    const title = String((await readJson(req)).title || "").trim().slice(0, 80);
    if (!title) throw httpErr(400, "bad_request", "Empty title");
    if (!(await db.get(`chatIndex/${uid}/${id}`))) throw httpErr(404, "not_found", "Chat not found");
    await db.put(`chatIndex/${uid}/${id}/title`, title);
    return json({ ok: true });
  }

  if (req.method === "DELETE") {
    await db.update({ [`chatIndex/${uid}/${id}`]: null, [`chatData/${uid}/${id}`]: null });
    return json({ ok: true });
  }

  throw httpErr(405, "bad_request", "Method not allowed");
});

export const config = { path: ["/api/chats", "/api/chats/*"] };
