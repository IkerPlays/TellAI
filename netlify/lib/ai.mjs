// Modelos: Qwen3-Coder (código) y Whisper (voz a texto) vía Hugging Face Inference Providers.
import { httpErr } from "./http.mjs";

const HF = "https://router.huggingface.co";
export const CODER_MODEL = () => process.env.CODER_MODEL || "Qwen/Qwen3-Coder-30B-A3B-Instruct";
export const STT_MODEL = () => process.env.STT_MODEL || "openai/whisper-large-v3-turbo";

export const SYSTEM_PROMPT =
  "You are TellAI, an expert programming assistant. Always answer in the same language the user writes in. " +
  "Be concise and precise. Put code in fenced blocks with a language tag.";

const MAX_AUDIO = 10 * 1024 * 1024;
const MAX_CONTEXT_MESSAGES = 30;
const MAX_CHARS = 60_000;

const token = () => {
  const t = process.env.HF_TOKEN;
  if (!t) throw httpErr(500, "server_config", "HF_TOKEN is not configured");
  return t;
};

/** Valida mensajes y se queda con los últimos N dentro del límite de caracteres. */
export function cleanMessages(messages) {
  if (!Array.isArray(messages)) throw httpErr(400, "bad_request", "messages must be an array");
  const valid = messages
    .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && m.content)
    .map((m) => ({ role: m.role, content: m.content }));
  const out = [];
  let chars = 0;
  for (const m of valid.slice(-MAX_CONTEXT_MESSAGES).reverse()) {
    chars += m.content.length;
    if (chars > MAX_CHARS && out.length) break;
    out.unshift(m);
  }
  if (!out.length) throw httpErr(400, "bad_request", "No valid messages");
  if (chars > MAX_CHARS && out.length === 1) throw httpErr(413, "too_large", "Message too long");
  return out;
}

export async function chatUpstream(messages, { stream = false, signal } = {}) {
  const res = await fetch(`${HF}/v1/chat/completions`, {
    method: "POST",
    signal,
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: CODER_MODEL(),
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      stream,
      max_tokens: 2048,
      temperature: 0.4,
    }),
  });
  if (!res.ok) throw httpErr(502, "upstream", `Code model failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  return res;
}

export async function chatText(messages) {
  const data = await (await chatUpstream(messages)).json();
  return data.choices?.[0]?.message?.content ?? "";
}

export async function transcribe(bytes, mime = "audio/webm") {
  if (!bytes?.byteLength) throw httpErr(400, "bad_request", "Empty audio");
  if (bytes.byteLength > MAX_AUDIO) throw httpErr(413, "too_large", "Audio too large (max 10 MB)");
  const res = await fetch(`${HF}/hf-inference/models/${STT_MODEL()}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token()}`, "content-type": mime.split(";")[0] || "audio/webm" },
    body: bytes,
  });
  if (!res.ok) throw httpErr(502, "upstream", `Whisper failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  return ((await res.json()).text || "").trim();
}
