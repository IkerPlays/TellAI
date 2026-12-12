// Utilidades compartidas: llamadas a Hugging Face Inference Providers + seguridad.

const HF_ROUTER = "https://router.huggingface.co";
export const CODER_MODEL = () => process.env.CODER_MODEL || "Qwen/Qwen3-Coder-30B-A3B-Instruct";
export const STT_MODEL = () => process.env.STT_MODEL || "openai/whisper-large-v3-turbo";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_MESSAGES = 40;
const MAX_CHARS = 60_000;

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

export const err = (status, message) => json({ error: message }, status);

function token() {
  const t = process.env.HF_TOKEN;
  if (!t) throw Object.assign(new Error("HF_TOKEN no configurado en Netlify"), { status: 500 });
  return t;
}

/** Acceso para programas externos: Authorization: Bearer <clave de TELLAI_API_KEYS>. */
export function checkApiKey(req) {
  const keys = (process.env.TELLAI_API_KEYS || "").split(",").map((k) => k.trim()).filter(Boolean);
  if (!keys.length) return err(500, "TELLAI_API_KEYS no configurado en Netlify");
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!given || !keys.includes(given)) return err(401, "API key inválida o ausente");
  return null;
}

/** Acceso para la web: solo peticiones del mismo origen (el navegador de tellai-web). */
export function checkSameOrigin(req) {
  const site = req.headers.get("sec-fetch-site");
  if (site === "same-origin") return null;
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host === new URL(req.url).host) return null;
  return err(403, "Solo accesible desde la web. Para código usa /api/call con API key.");
}

/** Valida y recorta los mensajes de chat. */
export function cleanMessages(messages) {
  if (!Array.isArray(messages) || !messages.length) throw Object.assign(new Error("messages vacío"), { status: 400 });
  const out = messages
    .slice(-MAX_MESSAGES)
    .filter((m) => m && ["system", "user", "assistant"].includes(m.role) && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content }));
  if (!out.length) throw Object.assign(new Error("messages inválido"), { status: 400 });
  if (out.reduce((n, m) => n + m.content.length, 0) > MAX_CHARS)
    throw Object.assign(new Error("Conversación demasiado larga"), { status: 413 });
  return out;
}

/** Chat con Qwen3-Coder. Devuelve la Response de HF (stream SSE si stream=true). */
export async function chatUpstream(messages, { stream = false } = {}) {
  const res = await fetch(`${HF_ROUTER}/v1/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: JSON.stringify({ model: CODER_MODEL(), messages, stream, max_tokens: 2048, temperature: 0.4 }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500);
    throw Object.assign(new Error(`Modelo de código falló (${res.status}): ${detail}`), { status: 502 });
  }
  return res;
}

export async function chatText(messages) {
  const res = await chatUpstream(messages, { stream: false });
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

/** Voz a texto con Whisper. `bytes` = ArrayBuffer/Uint8Array del audio. */
export async function transcribe(bytes, mime = "audio/webm") {
  if (!bytes?.byteLength) throw Object.assign(new Error("Audio vacío"), { status: 400 });
  if (bytes.byteLength > MAX_AUDIO_BYTES) throw Object.assign(new Error("Audio demasiado grande (máx 10 MB)"), { status: 413 });
  const res = await fetch(`${HF_ROUTER}/hf-inference/models/${STT_MODEL()}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token()}`, "content-type": mime.split(";")[0] || "audio/webm" },
    body: bytes,
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500);
    throw Object.assign(new Error(`Whisper falló (${res.status}): ${detail}`), { status: 502 });
  }
  const data = await res.json();
  return (data.text || "").trim();
}

/** Envuelve un handler para devolver errores como JSON. */
export const handle = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    return err(e.status || 500, e.message || "Error interno");
  }
};
