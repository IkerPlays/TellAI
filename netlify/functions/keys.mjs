// /api/keys  GET lista | POST {name} crea (devuelve la clave una sola vez) | DELETE /api/keys/:id revoca
import { randomBytes } from "node:crypto";
import { db } from "../lib/db.mjs";
import { json, handle, readJson, httpErr } from "../lib/http.mjs";
import { requireSameOrigin, requireUser, rateLimit, randomId, sha } from "../lib/session.mjs";

const MAX_KEYS = 10;

export default handle(async (req) => {
  requireSameOrigin(req);
  const { uid } = await requireUser(req);
  const id = new URL(req.url).pathname.split("/")[3];

  if (req.method === "GET") {
    const keys = (await db.get(`userKeys/${uid}`)) || {};
    return json({
      keys: Object.entries(keys)
        .map(([kid, k]) => ({ id: kid, name: k.name, prefix: k.prefix, createdAt: k.createdAt, lastUsed: k.lastUsed || null, uses: k.uses || 0 }))
        .sort((a, b) => b.createdAt - a.createdAt),
    });
  }

  if (req.method === "POST") {
    rateLimit(`keys:${uid}`, 10);
    const body = await readJson(req);
    const name = String(body.name || "").trim().slice(0, 40) || "Key";
    const existing = (await db.get(`userKeys/${uid}`)) || {};
    if (Object.keys(existing).length >= MAX_KEYS) throw httpErr(400, "too_many_keys", "Key limit reached");
    const key = `tk_${randomBytes(24).toString("base64url")}`;
    const kid = randomId(8);
    const hash = sha(key);
    await db.update({
      [`apiKeys/${hash}`]: { uid, id: kid },
      [`userKeys/${uid}/${kid}`]: { name, prefix: key.slice(0, 9), hash, createdAt: Date.now(), uses: 0 },
    });
    return json({ id: kid, name, key }, 201);
  }

  if (req.method === "DELETE" && id) {
    const rec = await db.get(`userKeys/${uid}/${id}`);
    if (!rec) throw httpErr(404, "not_found", "Key not found");
    await db.update({ [`apiKeys/${rec.hash}`]: null, [`userKeys/${uid}/${id}`]: null });
    return json({ ok: true });
  }

  throw httpErr(405, "bad_request", "Method not allowed");
});

export const config = { path: ["/api/keys", "/api/keys/*"] };
