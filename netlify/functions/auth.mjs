// /api/auth/register | login | logout | me
import { db } from "../lib/db.mjs";
import { json, handle, readJson, httpErr } from "../lib/http.mjs";
import { googleEnabled, googleStart, googleCallback } from "../lib/google.mjs";
import {
  requireSameOrigin, requireUser, rateLimitIp, randomId, emailKey,
  hashPassword, verifyPassword, createSession, sessionCookie, forgetSession,
} from "../lib/session.mjs";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });

async function signedIn(user, status = 200) {
  const token = await createSession(user.id);
  return json({ user: publicUser(user) }, status, { "set-cookie": sessionCookie(token) });
}

export default handle(async (req) => {
  const action = new URL(req.url).pathname.split("/").pop();

  // Flujo Google (navegaciones de redirección: no aplican las comprobaciones de origen de la API)
  if (action === "providers") return json({ google: googleEnabled() });
  if (action === "google") return googleStart(req);
  if (action === "callback") return googleCallback(req);

  requireSameOrigin(req);

  if (action === "me" && req.method === "GET") {
    const { uid } = await requireUser(req);
    const user = await db.get(`users/${uid}`);
    if (!user) throw httpErr(401, "unauthorized");
    return json({ user: publicUser(user) });
  }

  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");

  if (action === "logout") {
    try {
      const { uid, hash } = await requireUser(req);
      forgetSession(hash);
      await db.update({ [`sessions/${hash}`]: null, [`userSessions/${uid}/${hash}`]: null });
    } catch {}
    return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
  }

  rateLimitIp(req, "auth", 10);
  const body = await readJson(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!EMAIL_RE.test(email)) throw httpErr(400, "invalid_email", "Invalid email");

  if (action === "register") {
    if (password.length < 8 || password.length > 200) throw httpErr(400, "weak_password", "Password must be 8+ characters");
    const id = randomId(12);
    const name = String(body.name || "").trim().slice(0, 50) || email.split("@")[0];
    if (!(await db.createIfAbsent(`emailIndex/${emailKey(email)}`, id))) throw httpErr(409, "email_taken", "Email already registered");
    const user = { id, email, name, pass: await hashPassword(password), createdAt: Date.now() };
    await db.put(`users/${id}`, user);
    return signedIn(user, 201);
  }

  if (action === "login") {
    const uid = await db.get(`emailIndex/${emailKey(email)}`);
    const user = uid ? await db.get(`users/${uid}`) : null;
    const valid = await verifyPassword(password, user?.pass); // se ejecuta siempre (tiempo constante)
    if (!user || !valid) throw httpErr(401, "invalid_credentials", "Wrong email or password");
    return signedIn(user);
  }

  throw httpErr(404, "not_found", "Unknown action");
});

export const config = { path: "/api/auth/*" };
