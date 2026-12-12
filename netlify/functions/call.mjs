// POST /api/call  (para código / programas externos)  Authorization: Bearer <API key>
//
// Entradas (una de estas):
//   JSON:       { "prompt": "...", "messages": [...], "audio_base64": "...", "audio_mime": "audio/wav" }
//   multipart:  campos "audio" (archivo) y/o "prompt" (texto)
// Si viene audio, se transcribe con Whisper y el texto se usa como prompt.
// Respuesta: { "transcript": "..." | null, "reply": "...", "model": "..." }
import { checkApiKey, cleanMessages, chatText, transcribe, json, handle, err, CODER_MODEL } from "../lib/ai.mjs";

export default handle(async (req) => {
  if (req.method !== "POST") return err(405, "Usa POST");
  const denied = checkApiKey(req);
  if (denied) return denied;

  let prompt = "", messages = null, audio = null, mime = "audio/webm";
  const type = req.headers.get("content-type") || "";

  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    prompt = String(form.get("prompt") || "");
    const file = form.get("audio");
    if (file && typeof file !== "string") {
      audio = await file.arrayBuffer();
      mime = file.type || mime;
    }
  } else {
    const body = await req.json();
    prompt = body.prompt || "";
    messages = body.messages || null;
    if (body.audio_base64) {
      audio = Buffer.from(body.audio_base64, "base64");
      mime = body.audio_mime || mime;
    }
  }

  let transcript = null;
  if (audio) {
    transcript = await transcribe(audio, mime);
    prompt = prompt ? `${prompt}\n\n${transcript}` : transcript;
  }

  const chat = messages ? cleanMessages(messages) : [];
  if (prompt) chat.push({ role: "user", content: prompt });
  if (!chat.length) return err(400, "Envía prompt, messages o audio");

  const reply = await chatText(cleanMessages(chat));
  return json({ transcript, reply, model: CODER_MODEL() });
});

export const config = { path: "/api/call" };
