// Inicio de sesión con Google (OAuth 2.0 authorization code, en el servidor).
// El id_token llega directamente del endpoint de token de Google por TLS, junto con client_secret,
// por lo que se valida iss/aud/exp/nonce/email_verified sin necesidad de comprobar la firma.
import { db } from "./db.mjs";
import { httpErr } from "./http.mjs";
import {
  randomId, emailKey, createSession, sessionCookie, rateLimitIp, parseCookies,
  revokeUserSessions, revokeUserKeys,
} from "./session.mjs";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const OAUTH_COOKIE = "tk_oauth";
const clearOauth = `${OAUTH_COOKIE}=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const redirectUri = (req) => `${new URL(req.url).origin}/api/auth/google/callback`;

function redirect(location, cookies = []) {
  const headers = new Headers({ location, "cache-control": "no-store" });
  cookies.forEach((c) => headers.append("set-cookie", c));
  return new Response(null, { status: 302, headers });
}
const fail = (code) => redirect(`/?auth_error=${encodeURIComponent(code)}`, [clearOauth]);

export function googleStart(req) {
  try {
    if (!googleEnabled()) throw httpErr(500, "server_config");
    rateLimitIp(req, "gstart", 20);
  } catch (e) {
    return fail(e.code || "google_failed");
  }
  const state = randomId(16), nonce = randomId(16);
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
  });
  // SameSite=Lax: la vuelta desde Google es una navegación cruzada y Strict no enviaría la cookie.
  const cookie = `${OAUTH_COOKIE}=${state}.${nonce}; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
  return redirect(`${AUTH_URL}?${q}`, [cookie]);
}

async function exchange(code, req) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(req),
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw httpErr(400, "google_failed", "Token exchange failed");
  const { id_token } = await res.json();
  try {
    return JSON.parse(Buffer.from(String(id_token).split(".")[1], "base64url").toString());
  } catch {
    throw httpErr(400, "google_failed", "Bad id_token");
  }
}

async function findOrCreate(claims) {
  const email = claims.email.toLowerCase();
  const ek = emailKey(email);
  const uid = await db.get(`emailIndex/${ek}`);

  if (uid) {
    const user = await db.get(`users/${uid}`);
    if (!user) throw httpErr(400, "google_failed", "Orphan email index");
    if (user.googleId) {
      if (user.googleId !== claims.sub) throw httpErr(403, "forbidden", "Google account mismatch");
      return user;
    }
    // Cuenta creada antes con contraseña (correo sin verificar). Para impedir que quien la registró
    // primero conserve acceso, al vincular se elimina la contraseña y se revocan sesiones y API keys.
    await Promise.all([revokeUserSessions(uid), revokeUserKeys(uid)]);
    await db.update({ [`users/${uid}/googleId`]: claims.sub, [`users/${uid}/pass`]: null });
    return { ...user, googleId: claims.sub, pass: null };
  }

  const id = randomId(12);
  if (!(await db.createIfAbsent(`emailIndex/${ek}`, id))) throw httpErr(409, "google_failed", "Race on signup");
  const user = {
    id, email, googleId: claims.sub, createdAt: Date.now(),
    name: String(claims.name || email.split("@")[0]).slice(0, 50),
  };
  await db.put(`users/${id}`, user);
  return user;
}

export async function googleCallback(req) {
  try {
    if (!googleEnabled()) throw httpErr(500, "server_config");
    const url = new URL(req.url);
    const [state, nonce] = (parseCookies(req)[OAUTH_COOKIE] || "").split(".");
    const code = url.searchParams.get("code");
    if (url.searchParams.get("error") || !code || !state || state !== url.searchParams.get("state")) {
      throw httpErr(400, "google_failed", "Invalid OAuth response");
    }
    const c = await exchange(code, req);
    const issOk = c.iss === "https://accounts.google.com" || c.iss === "accounts.google.com";
    if (!issOk || c.aud !== process.env.GOOGLE_CLIENT_ID || !(c.exp * 1000 > Date.now()) || c.nonce !== nonce || !c.sub || typeof c.email !== "string") {
      throw httpErr(400, "google_failed", "Invalid id_token");
    }
    if (c.email_verified !== true) throw httpErr(400, "email_unverified", "Google email not verified");
    const user = await findOrCreate(c);
    return redirect("/", [sessionCookie(await createSession(user.id)), clearOauth]);
  } catch (e) {
    if (!e.status) console.error(e);
    return fail(e.code || "google_failed");
  }
}
