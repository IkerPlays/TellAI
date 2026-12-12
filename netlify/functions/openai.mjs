// Puente compatible con la API de OpenAI: sirve para conectar SDKs y herramientas (Cursor, Continue, LangChain,
// el SDK oficial de OpenAI...) cambiando solo la base URL y la clave:
//   base_url = https://TU-SITIO/api/v1      api_key = tk_...
// Rutas: GET /models · POST /chat/completions (stream o no) · POST /audio/transcriptions · POST /audio/speech
import { json, httpErr } from "../lib/http.mjs";
import { requireApiKey, rateLimit, touchKey } from "../lib/session.mjs";
import { chatUpstream, cleanMessages, transcribe, speech } from "../lib/ai.mjs";
import { publicModels } from "../lib/models.mjs";

const oaiError = (e) => {
  if (!e.status) console.error(e);
  const type = e.status === 401 ? "authentication_error" : e.status === 429 ? "rate_limit_error" : e.status >= 500 ? "api_error" : "invalid_request_error";
  return json({ error: { message: e.status ? e.message : "Internal error", type, code: e.code || "server", ...(e.detail ? { detail: e.detail } : {}) } }, e.status || 500);
};

// Acepta content como texto o como lista de partes ({type:"text", text}); ignora las partes que no son texto.
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p?.type === "text" && typeof p.text === "string").map((p) => p.text).join("\n") : "");

export default async (req) => {
  try {
    const { uid, id } = await requireApiKey(req);
    rateLimit(`oai:${id}`, 60);
    const path = new URL(req.url).pathname.replace(/^\/api\/v1/, "").replace(/\/+$/, "");

    if (path === "/models" && req.method === "GET") {
      await touchKey(uid, id);
      return json({ object: "list", data: publicModels().chat.map((m) => ({ id: m.id, object: "model", created: 0, owned_by: "tellai", context_length: m.context })) });
    }

    if (path === "/chat/completions" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { throw httpErr(400, "bad_request", "Invalid JSON body"); }
      if (!body || typeof body !== "object" || !Array.isArray(body.messages)) throw httpErr(400, "bad_request", "messages must be an array");
      const system = body.messages.filter((m) => m?.role === "system" || m?.role === "developer").map((m) => textOf(m.content)).filter(Boolean).join("\n\n");
      const msgs = body.messages.filter((m) => m?.role === "user" || m?.role === "assistant").map((m) => ({ role: m.role, content: textOf(m.content) }));
      const stream = body.stream === true;
      const [upstream] = await Promise.all([
        chatUpstream(cleanMessages(msgs), { model: body.model, stream, maxTokens: body.max_tokens ?? body.max_completion_tokens, temperature: body.temperature, instructions: system || undefined }),
        touchKey(uid, id),
      ]);
      if (stream) return new Response(upstream.body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
      return json(await upstream.json());
    }

    if (path === "/audio/transcriptions" && req.method === "POST") {
      let bytes, mime = "audio/webm", language;
      if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
        const form = await req.formData();
        const file = form.get("file");
        if (!file || typeof file === "string") throw httpErr(400, "bad_request", "Missing file field");
        bytes = await file.arrayBuffer(); mime = file.type || mime; language = form.get("language") || undefined;
      } else throw httpErr(400, "bad_request", "Use multipart/form-data with a file field");
      const [{ text }] = await Promise.all([transcribe(bytes, mime, { language: typeof language === "string" ? language : undefined }), touchKey(uid, id)]);
      return json({ text });
    }

    if (path === "/audio/speech" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { throw httpErr(400, "bad_request", "Invalid JSON body"); }
      const [res] = await Promise.all([speech(body?.input, { voice: body?.voice, speed: body?.speed }), touchKey(uid, id)]);
      return new Response(res.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
    }

    throw httpErr(404, "not_found", "Unknown endpoint. Available: /models, /chat/completions, /audio/transcriptions, /audio/speech");
  } catch (e) {
    return oaiError(e);
  }
};

export const config = { path: "/api/v1/*" };
