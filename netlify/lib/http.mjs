// Helpers HTTP comunes.
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

/** Error con código estable (el cliente lo traduce) y mensaje en inglés. */
export const httpErr = (status, code, message = code, detail) => Object.assign(new Error(message), { status, code, detail });

export const handle = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    if (!e.status) console.error(e);
    return json(
      { error: e.status ? e.message : "Internal error", code: e.code || "server", ...(e.detail ? { detail: e.detail } : {}) },
      e.status || 500,
    );
  }
};

export async function readJson(req) {
  try {
    const body = await req.json();
    if (body && typeof body === "object") return body;
  } catch {}
  throw httpErr(400, "bad_request", "Invalid JSON body");
}

export const clientIp = (req) =>
  req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
export const CHAT_ID = /^[\w-]{6,40}$/;
