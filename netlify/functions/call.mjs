// POST /api/call  (código / programas externos)  Authorization: Bearer tk_...
// Entradas: JSON { prompt?, messages?, audio_base64?, audio_mime? }  o  multipart (audio, prompt)
// Respuesta: { transcript: string|null, reply: string, model: string }
import { db } from "../lib/db.mjs";
import { handle, json, httpErr, readJson } from "../lib/http.mjs";
import { requireApiKey, rateLimit } from "../lib/session.mjs";
import { cleanMessages, chatText, transcribe, CODER_MODEL } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") throw httpErr(405, "bad_request", "Use POST");
  const { uid, id } = await requireApiKey(req);
  rateLimit(`call:${id}`, 30);

  let prompt = "", messages = [], audio = null, mime = "audio/webm";
  if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
    const form = await req.formData();
    prompt = String(form.get("prompt") || "");
    const file = form.get("audio");
    if (file && typeof file !== "string") {
      audio = await file.arrayBuffer();
      mime = file.type || mime;
    }
  } else {
    const body = await readJson(req);
    prompt = typeof body.prompt === "string" ? body.prompt : "";
    messages = Array.isArray(body.messages) ? body.messages : [];
    if (body.audio_base64) {
      audio = Buffer.from(String(body.audio_base64), "base64");
      mime = body.audio_mime || mime;
    }
  }

  let transcript = null;
  if (audio) {
    transcript = await transcribe(audio, mime);
    prompt = prompt ? `${prompt}\n\n${transcript}` : transcript;
  }
  const chat = [...messages];
  if (prompt) chat.push({ role: "user", content: prompt });
  if (!chat.length) throw httpErr(400, "bad_request", "Send prompt, messages or audio");

  const [reply] = await Promise.all([
    chatText(cleanMessages(chat)),
    db.update({ [`userKeys/${uid}/${id}/lastUsed`]: Date.now(), [`userKeys/${uid}/${id}/uses`]: { ".sv": { increment: 1 } } }).catch(() => {}),
  ]);
  return json({ transcript, reply, model: CODER_MODEL() });
});

export const config = { path: "/api/call" };
