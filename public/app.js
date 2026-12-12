import { t, setLang, getLang, LANGS, applyI18n } from "./i18n.js";
import { firebaseConfig } from "./firebase-config.js";
import { renderMarkdown, plainText } from "./markdown.js";
import { highlight } from "./highlight.js";

const $ = (s) => document.querySelector(s);
const app = $("#app"), log = $("#log"), form = $("#form"), input = $("#input");
const micBtn = $("#mic"), sendBtn = $("#send"), chatsEl = $("#chats"), titleEl = $("#title");
const authDlg = $("#auth"), keysDlg = $("#keys");

const state = { user: null, chats: [], chatId: null, busy: false, abort: null, models: [], model: null };
const modelSel = $("#model");

// ---------- API ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Las lecturas (GET) se reintentan ante fallos de red o 502/503/504; todas tienen timeout.
async function api(path, { method = "GET", body } = {}) {
  const attempts = method === "GET" ? 3 : 1;
  for (let i = 1; ; i++) {
    let res;
    try {
      res = await fetch(`/api/${path}`, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(25_000),
      });
    } catch {
      if (i < attempts) { await sleep(400 * i); continue; }
      throw new Error(t("err_network"));
    }
    if (i < attempts && [502, 503, 504].includes(res.status)) { await sleep(400 * i); continue; }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw apiError(data, res.status);
    return data;
  }
}
function apiError(data, status) {
  const e = new Error((data.code && t(`err_${data.code}`, "")) || t("err_generic"));
  e.status = status;
  e.code = data.code;
  e.detail = data.detail; // texto del proveedor del modelo, para diagnosticar
  return e;
}
function handleError(e) {
  if (e.status === 401 && state.user) { state.user = null; showAuth(); }
  return e.message;
}

// ---------- Render (Markdown minimo y seguro, solo DOM) ----------
function codeBlock(raw) {
  const m = raw.match(/^```([^\n`]*)\n?([\s\S]*?)(?:```)?$/);
  const wrap = document.createElement("div"); wrap.className = "code";
  const head = document.createElement("div"); head.className = "code-head";
  const lang = document.createElement("span"); lang.textContent = (m?.[1] || "").trim();
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "copy"; btn.dataset.copy = "1"; btn.textContent = t("copy");
  head.append(lang, btn);
  const pre = document.createElement("pre"), code = document.createElement("code");
  code.appendChild(highlight((m?.[2] ?? "").replace(/\n$/, ""), m?.[1]));
  pre.appendChild(code);
  wrap.append(head, pre);
  return wrap;
}
function renderMessage(el, text) {
  el._raw = text; // texto original, para copiar
  const frag = document.createDocumentFragment();
  renderMarkdown(frag, text, codeBlock);
  el.replaceChildren(frag);
}
const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 120;
function addMsg(role, text = "", cls = "") {
  log.querySelector(".hint")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${role} ${cls}`.trim();
  if (text) renderMessage(el, text);
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}
// Mensaje de error en el chat; si el servidor dio detalle del proveedor se muestra debajo, en pequeño.
function showError(el, e) {
  renderMessage(el, handleError(e));
  el.classList.add("error-msg");
  if (e.detail) {
    const d = document.createElement("p");
    d.className = "detail";
    d.textContent = `${t("details")}: ${e.detail}`;
    el.appendChild(d);
  }
}
function typingDots(el) {
  const s = document.createElement("span"); s.className = "typing";
  s.innerHTML = "<i></i><i></i><i></i>";
  el.replaceChildren(s);
}
// ---------- Modelos ----------
const MODEL_KEY = "tellai.model";
async function loadModels() {
  try {
    const data = await api("models");
    state.models = data.chat; state.sttEngine = data.stt_engine;
    modelSel.replaceChildren(...data.chat.map((m) => { const o = document.createElement("option"); o.value = m.id; o.textContent = m.name + (m.vision ? " · " + t("tagVision") : "") + (m.reasoning ? " · " + t("tagReasoning") : ""); return o; }));
    const saved = localStorage.getItem(MODEL_KEY);
    setModel(data.chat.some((m) => m.id === saved) ? saved : data.default);
  } catch { modelSel.disabled = true; }
}
function setModel(id) {
  if (!state.models.some((m) => m.id === id)) return;
  state.model = id; modelSel.value = id;
}
modelSel.addEventListener("change", () => { state.model = modelSel.value; localStorage.setItem(MODEL_KEY, state.model); });

// ---------- Leer en voz alta (texto a voz) ----------
let player = null; // { audio, btn }
const audioCache = new Map(); // texto -> URL blob
function speakText(raw) { return plainText(raw).slice(0, 4000); }
function stopSpeaking() {
  if (!player) return;
  player.audio.pause(); player.btn.classList.remove("speaking"); player.btn.title = t("speak"); player = null;
}
async function speak(btn, raw) {
  if (player?.btn === btn) return stopSpeaking();
  stopSpeaking();
  const text = speakText(raw);
  if (!text) return;
  btn.classList.add("speaking"); btn.title = t("speaking");
  try {
    let url = audioCache.get(text);
    if (!url) {
      const res = await fetch("/api/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(60_000) })
        .catch(() => { throw new Error(t("err_network")); });
      if (!res.ok) throw apiError(await res.json().catch(() => ({})), res.status);
      url = URL.createObjectURL(await res.blob());
      audioCache.set(text, url);
      if (audioCache.size > 8) { const [k, v] = audioCache.entries().next().value; URL.revokeObjectURL(v); audioCache.delete(k); }
    }
    const audio = new Audio(url);
    player = { audio, btn };
    audio.addEventListener("ended", () => { if (player?.audio === audio) stopSpeaking(); });
    await audio.play();
  } catch (e) {
    stopSpeaking(); btn.classList.remove("speaking"); btn.title = t("speak");
    const bar = btn.closest(".msg");
    bar?.insertAdjacentElement("afterend", Object.assign(document.createElement("div"), { className: "msg assistant error-msg", textContent: e.message }));
    setTimeout(() => document.querySelectorAll(".msg.error-msg").forEach((x) => { if (!x.querySelector(".actions") && x.previousElementSibling === bar) x.remove(); }), 6000);
  }
}

// Acciones (copiar / regenerar) solo en la ultima respuesta del asistente.
function decorate(el) {
  log.querySelectorAll(".actions").forEach((a) => a.remove());
  if (!el || !el.classList.contains("assistant") || el.classList.contains("error-msg") || !el.textContent.trim()) return;
  const bar = document.createElement("div"); bar.className = "actions";
  for (const [act, icon, key] of [["copy-msg", "copy", "copy"], ["speak", "speaker", "speak"], ["regen", "refresh", "regenerate"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "icon"; b.dataset.act = act; b.title = t(key);
    b.setAttribute("aria-label", b.title);
    b.innerHTML = `<svg class="ic"><use href="#i-${icon}"/></svg>`;
    bar.appendChild(b);
  }
  el.appendChild(bar);
}
const downBtn = $("#down");
log.addEventListener("scroll", () => { downBtn.hidden = nearBottom(); }, { passive: true });
downBtn.addEventListener("click", () => log.scrollTo({ top: log.scrollHeight, behavior: "smooth" }));
function showHint() {
  const box = document.createElement("div"); box.className = "hint";
  const logo = document.createElement("div"); logo.className = "hint-logo"; logo.innerHTML = '<svg class="ic"><use href="#i-spark"/></svg>';
  const h = document.createElement("h2"); h.textContent = t("hintTitle");
  const p = document.createElement("p"); p.textContent = t("hint");
  const chips = document.createElement("div"); chips.className = "chips";
  for (const k of ["chip1", "chip2", "chip3", "chip4"]) {
    const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = t(k);
    b.addEventListener("click", () => { if (!state.busy) send(t(k + "p")); });
    chips.appendChild(b);
  }
  box.append(logo, h, p, chips);
  log.replaceChildren(box);
}
log.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-copy]");
  if (btn) {
    await navigator.clipboard.writeText(btn.closest(".code").querySelector("code").textContent).catch(() => {});
    btn.textContent = t("copied");
    setTimeout(() => (btn.textContent = t("copy")), 1500);
    return;
  }
  const act = e.target.closest("[data-act]");
  if (!act) return;
  const msg = act.closest(".msg");
  if (act.dataset.act === "copy-msg") {
    await navigator.clipboard.writeText((msg._raw || msg.textContent).trim()).catch(() => {});
    act.title = t("copied");
    setTimeout(() => (act.title = t("copy")), 1500);
  } else if (act.dataset.act === "speak") {
    speak(act, msg._raw || msg.textContent);
  } else if (act.dataset.act === "regen" && !state.busy && state.chatId) {
    msg.remove();
    send("", { regenerate: true });
  }
});

// ---------- Chats ----------
function dateGroup(ts) {
  const d = new Date(ts || 0), now = new Date();
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return days <= 0 ? "gToday" : days === 1 ? "gYesterday" : days < 8 ? "gWeek" : "gOlder";
}
function renderChats() {
  updateExport();
  chatsEl.replaceChildren();
  if (!state.chats.length) {
    const p = document.createElement("p"); p.className = "empty"; p.textContent = t("noChats"); chatsEl.appendChild(p); return;
  }
  const q = $("#search").value.trim().toLowerCase();
  const shown = q ? state.chats.filter((c) => c.title.toLowerCase().includes(q)) : state.chats;
  if (!shown.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = t("noResults"); chatsEl.appendChild(p); return; }
  let group = null;
  for (const c of shown) {
    const g = dateGroup(c.updatedAt);
    if (g !== group) { group = g; const h = document.createElement("div"); h.className = "group"; h.textContent = t(g); chatsEl.appendChild(h); }
    const row = document.createElement("div");
    row.className = `chat-item${c.id === state.chatId ? " active" : ""}`;
    const open = document.createElement("button"); open.className = "open"; open.textContent = c.title; open.dataset.id = c.id;
    const ren = document.createElement("button"); ren.className = "icon"; ren.dataset.ren = c.id; ren.title = t("rename");
    ren.setAttribute("aria-label", t("rename"));
    ren.innerHTML = '<svg class="ic"><use href="#i-edit"/></svg>';
    const del = document.createElement("button"); del.className = "icon"; del.dataset.del = c.id; del.title = t("deleteChat");
    del.setAttribute("aria-label", t("deleteChat"));
    del.innerHTML = '<svg class="ic"><use href="#i-trash"/></svg>';
    row.append(open, ren, del);
    chatsEl.appendChild(row);
  }
}
chatsEl.addEventListener("click", async (e) => {
  const open = e.target.closest("[data-id]"), del = e.target.closest("[data-del]"), ren = e.target.closest("[data-ren]");
  try {
    if (ren) startRename(ren.dataset.ren, ren.closest(".chat-item"));
    else if (open) await openChat(open.dataset.id);
    else if (del && confirm(t("confirmDeleteChat"))) {
      await api(`chats/${del.dataset.del}`, { method: "DELETE" });
      state.chats = state.chats.filter((c) => c.id !== del.dataset.del);
      if (state.chatId === del.dataset.del) newChat();
      renderChats();
    }
  } catch (err) { addMsg("assistant", handleError(err), "error-msg"); }
});
function startRename(id, row) {
  const chat = state.chats.find((c) => c.id === id);
  if (!chat) return;
  const inp = document.createElement("input");
  inp.className = "rename"; inp.value = chat.title; inp.maxLength = 80;
  row.replaceChildren(inp);
  inp.focus(); inp.select();
  let done = false;
  const finish = async (save) => {
    if (done) return; done = true;
    const title = inp.value.trim();
    if (save && title && title !== chat.title) {
      const old = chat.title; chat.title = title;
      if (state.chatId === id) setTitle(title);
      try { await api(`chats/${id}`, { method: "PATCH", body: { title } }); }
      catch (err) { chat.title = old; if (state.chatId === id) setTitle(old); addMsg("assistant", handleError(err), "error-msg"); }
    }
    renderChats();
  };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); });
  inp.addEventListener("blur", () => finish(true));
}
function setTitle(text) {
  titleEl.textContent = text;
  document.title = text === "TellAI" ? "TellAI" : `${text} - TellAI`;
}
async function loadChats() {
  state.chats = (await api("chats")).chats;
  renderChats();
}
async function openChat(id) {
  if (state.busy) return;
  const data = await api(`chats/${id}`);
  state.chatId = id;
  setTitle(data.title);
  if (data.model) setModel(data.model);
  log.replaceChildren();
  data.messages.forEach((m) => addMsg(m.role, m.content));
  decorate(log.lastElementChild);
  log.scrollTop = log.scrollHeight;
  renderChats();
  app.classList.remove("open");
}
function newChat() {
  if (state.busy) return;
  state.chatId = null;
  stopSpeaking();
  setModel(localStorage.getItem(MODEL_KEY) || state.model);
  setTitle("TellAI");
  showHint();
  renderChats();
  app.classList.remove("open");
  input.focus();
}
$("#new").addEventListener("click", newChat);
$("#menu").addEventListener("click", () => app.classList.toggle(matchMedia("(max-width: 760px)").matches ? "open" : "collapsed"));
$("#scrim").addEventListener("click", () => app.classList.remove("open"));

// ---------- Enviar (streaming SSE) ----------
function setBusy(v) {
  state.busy = v;
  sendBtn.innerHTML = `<svg class="ic"><use href="#i-${v ? "stop" : "send"}"/></svg>`;
  sendBtn.title = t(v ? "stop" : "send");
  sendBtn.setAttribute("aria-label", sendBtn.title);
  sendBtn.type = v ? "button" : "submit";
}
async function send(text, { regenerate = false } = {}) {
  text = text.trim();
  if ((!text && !regenerate) || state.busy) return;
  setBusy(true);
  log.querySelectorAll(".actions").forEach((a) => a.remove());
  if (!regenerate) addMsg("user", text);
  const botEl = addMsg("assistant");
  typingDots(botEl);
  botEl.classList.add("streaming");
  state.abort = new AbortController();
  let reply = "", raf = 0;
  const paint = () => { raf = 0; const stick = nearBottom(); renderMessage(botEl, reply); if (stick) log.scrollTop = log.scrollHeight; };
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chatId: state.chatId, message: text, regenerate, model: state.model }),
      signal: state.abort.signal,
    }).catch((e) => { if (e.name === "AbortError") throw e; throw new Error(t("err_network")); });
    if (!res.ok) throw apiError(await res.json().catch(() => ({})), res.status);

    const id = res.headers.get("x-chat-id");
    if (id && id !== state.chatId) {
      state.chatId = id;
      state.chats.unshift({ id, title: text.replace(/\s+/g, " ").slice(0, 60), updatedAt: Date.now() });
      setTitle(state.chats[0].title);
    }
    renderChats();

    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try { reply += JSON.parse(data).choices?.[0]?.delta?.content || ""; } catch {}
      }
      if (!raf) raf = requestAnimationFrame(paint);
    }
    cancelAnimationFrame(raf);
    paint();
    decorate(botEl);
    const cur = state.chats.find((c) => c.id === state.chatId);
    if (cur) { cur.updatedAt = Date.now(); state.chats.sort((a, b) => b.updatedAt - a.updatedAt); renderChats(); }
  } catch (e) {
    cancelAnimationFrame(raf);
    if (e.name === "AbortError") { if (reply) { paint(); decorate(botEl); } else botEl.remove(); }
    else { showError(botEl, e); }
  } finally {
    botEl.classList.remove("streaming");
    state.abort = null;
    setBusy(false);
    input.focus();
  }
}
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = ""; input.style.height = "auto";
  send(text);
});
sendBtn.addEventListener("click", () => { if (state.busy) state.abort?.abort(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.busy && !document.querySelector("dialog[open]")) state.abort?.abort();
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
});
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; });

// Decodifica la grabacion a PCM float, mono, 16 kHz (lo que necesita Whisper).
async function toPcm(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const RATE = 16000, frames = Math.max(1, Math.ceil(decoded.duration * RATE));
    const off = new OfflineAudioContext(1, frames, RATE);
    const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
    return (await off.startRendering()).getChannelData(0);
  } finally { ctx.close().catch(() => {}); }
}
// PCM -> WAV 16 bit (3,8 MB como maximo en 2 min): formato que aceptan todos los servicios de voz.
function pcmToWav(pcm) {
  const RATE = 16000, buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

// Whisper dentro del navegador (worker): gratis, sin clave y el audio no sale del dispositivo.
const WHISPER_LANG = { es: "spanish", en: "english", fr: "french", de: "german", pt: "portuguese", it: "italian" };
let whisper = null, whisperId = 0, onWhisperProgress = null;
function getWhisper() {
  if (whisper) return whisper;
  whisper = new Worker("/whisper-worker.js", { type: "module" });
  whisper.addEventListener("message", ({ data }) => { if (data.type === "progress") onWhisperProgress?.(data); });
  return whisper;
}
function preloadWhisper() { if (state.sttEngine !== "groq") { try { getWhisper().postMessage({ type: "load" }); } catch {} } }
function browserTranscribe(pcm) {
  return new Promise((resolve, reject) => {
    let w;
    try { w = getWhisper(); } catch (e) { return reject(e); }
    const id = ++whisperId;
    const done = ({ data }) => {
      const mine = data.type === "result" && data.id === id, err = data.type === "error" && (data.id === id || data.id === undefined);
      if (!mine && !err) return;
      w.removeEventListener("message", done); w.removeEventListener("error", fail);
      mine ? resolve(data.text) : reject(new Error(data.message));
    };
    const fail = (e) => { w.removeEventListener("message", done); w.removeEventListener("error", fail); whisper = null; reject(new Error(e.message || "worker")); };
    w.addEventListener("message", done); w.addEventListener("error", fail);
    // Whisper no detecta el idioma en el navegador (usaria ingles): se usa el idioma de la interfaz.
    w.postMessage({ type: "transcribe", id, audio: pcm, language: WHISPER_LANG[getLang()] || "english" }, [pcm.buffer]);
  });
}
async function serverTranscribe(audio) {
  const res = await fetch(`/api/transcribe?lang=${getLang()}`, { method: "POST", headers: { "content-type": audio.type }, body: audio, signal: AbortSignal.timeout(60_000) })
    .catch(() => { throw new Error(t("err_network")); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(data, res.status);
  return data.text || "";
}
/** Voz a texto: servidor (Whisper en Groq) si esta configurado; si no, Whisper en el navegador. Cada uno respalda al otro. */
async function transcribeAudio(blob, onProgress) {
  const pcm = await toPcm(blob).catch(() => null);
  const wav = pcm ? pcmToWav(pcm) : blob;
  const viaServer = () => serverTranscribe(wav);
  const viaBrowser = () => { onWhisperProgress = onProgress; return browserTranscribe(Float32Array.from(pcm)).finally(() => { onWhisperProgress = null; }); };
  const order = !pcm ? [viaServer] : state.sttEngine === "groq" ? [viaServer, viaBrowser] : [viaBrowser, viaServer];
  let firstErr;
  for (const run of order) {
    try { return await run(); } catch (e) { firstErr ??= e; console.warn("stt:", e.message); }
  }
  throw firstErr;
}

// ---------- Voz: graba -> /api/transcribe -> texto en la caja ----------
const MAX_REC_S = 120;
let recorder = null, recTimer = 0;
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function pickMime() {
  return ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => window.MediaRecorder?.isTypeSupported?.(m));
}
micBtn.addEventListener("click", async () => {
  if (recorder) return recorder.stop();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return addMsg("assistant", t("micError"), "error-msg"); }
  const chunks = [];
  const mime = pickMime();
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = async () => {
    clearInterval(recTimer);
    stream.getTracks().forEach((tr) => tr.stop());
    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    recorder = null;
    micBtn.classList.remove("rec"); micBtn.title = t("mic"); micBtn.disabled = true;
    input.placeholder = t("transcribing");
    try {
      if (!blob.size) throw new Error(t("err_generic"));
      const text = await transcribeAudio(blob, (p) => { input.placeholder = `${t("sttLoading")} ${Math.min(99, Math.round((p.loaded / p.total) * 100))}%`; });
      if (!text) throw Object.assign(new Error(t("err_no_speech")), { status: 422 });
      input.value = `${input.value} ${text}`.trim();
      input.dispatchEvent(new Event("input"));
      input.focus();
    } catch (e) { const el = addMsg("assistant", "", "error-msg"); showError(el, e); }
    finally { input.placeholder = t("placeholder"); micBtn.disabled = false; }
  };
  recorder.start();
  preloadWhisper(); // mientras hablas se va descargando el modelo la primera vez
  micBtn.classList.add("rec"); micBtn.title = t("micStop");
  let secs = 0;
  input.placeholder = `${t("recording")} ${fmtTime(0)}`;
  recTimer = setInterval(() => {
    secs++;
    input.placeholder = `${t("recording")} ${fmtTime(secs)}`;
    if (secs >= MAX_REC_S) recorder?.stop();
  }, 1000);
});

// ---------- Cuenta ----------
let mode = "login";
function setMode(m) {
  mode = m;
  $("#tab-login").classList.toggle("active", m === "login");
  $("#tab-register").classList.toggle("active", m === "register");
  $("#name-row").hidden = m !== "register";
  $("#pass-hint").hidden = m !== "register";
  $("#a-pass").autocomplete = m === "register" ? "new-password" : "current-password";
  $("#auth-submit").textContent = t(m);
  $("#auth-error").textContent = "";
}
$("#tab-login").onclick = () => setMode("login");
$("#tab-register").onclick = () => setMode("register");
function showAuth() { app.hidden = true; setMode(mode); if (!authDlg.open) authDlg.showModal(); loadFirebase().catch(() => {}); }
authDlg.addEventListener("cancel", (e) => e.preventDefault()); // no se puede cerrar sin sesion
$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#auth-submit"); btn.disabled = true;
  try {
    const { user } = await api(`auth/${mode}`, {
      method: "POST",
      body: { email: $("#a-email").value, password: $("#a-pass").value, name: $("#a-name").value },
    });
    $("#a-pass").value = "";
    authDlg.close();
    await start(user);
  } catch (err) { $("#auth-error").textContent = err.message; }
  finally { btn.disabled = false; }
});
$("#logout").addEventListener("click", async () => {
  await api("auth/logout", { method: "POST" }).catch(() => {});
  state.user = null; state.chats = []; state.chatId = null;
  log.replaceChildren();
  showAuth();
});

// ---------- Google (Firebase Authentication) ----------
// El SDK se carga bajo demanda y se precarga al mostrar el login para no perder el gesto del usuario (popup).
const FB_SDK = "https://www.gstatic.com/firebasejs/11.0.2";
let fbPromise = null;
function loadFirebase() {
  fbPromise ??= Promise.all([import(`${FB_SDK}/firebase-app.js`), import(`${FB_SDK}/firebase-auth.js`)])
    .then(([app, auth]) => ({ auth, fa: auth.getAuth(app.initializeApp(firebaseConfig)) }))
    .catch((e) => { fbPromise = null; throw e; });
  return fbPromise;
}
const FB_ERRORS = {
  "auth/operation-not-allowed": "err_google_not_enabled",
  "auth/unauthorized-domain": "err_google_domain",
  "auth/network-request-failed": "err_network",
};
const FB_SILENT = ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"];

async function finishGoogle({ auth, fa }, result) {
  const idToken = await result.user.getIdToken();
  await auth.signOut(fa).catch(() => {}); // solo usamos Firebase para identificar; la sesion es la de TellAI
  const { user } = await api("auth/google", { method: "POST", body: { idToken } });
  authDlg.close();
  await start(user);
}
function googleError(e) {
  if (FB_SILENT.includes(e.code)) return "";
  if (typeof e.code === "string" && e.code.startsWith("auth/")) return t(FB_ERRORS[e.code] || "err_google_failed");
  return e.message || t("err_google_failed");
}
$("#google-btn").addEventListener("click", async () => {
  const btn = $("#google-btn"), errEl = $("#auth-error");
  btn.disabled = true; errEl.textContent = "";
  try {
    const fb = await loadFirebase();
    const provider = new fb.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    let result;
    try { result = await fb.auth.signInWithPopup(fb.fa, provider); }
    catch (e) {
      // Popup bloqueado (p. ej. algunos moviles): se usa redireccion y se completa al volver.
      if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment"].includes(e.code)) {
        sessionStorage.setItem("fbRedirect", "1");
        await fb.auth.signInWithRedirect(fb.fa, provider);
        return;
      }
      throw e;
    }
    await finishGoogle(fb, result);
  } catch (e) { errEl.textContent = googleError(e); }
  finally { btn.disabled = false; }
});

// ---------- API keys ----------
const fmtDate = (ms) => new Date(ms).toLocaleString(getLang());
async function loadKeys() {
  const { keys } = await api("keys");
  const ul = $("#key-list");
  ul.replaceChildren();
  if (!keys.length) { const li = document.createElement("li"); li.className = "muted"; li.textContent = t("noKeys"); ul.appendChild(li); }
  for (const k of keys) {
    const li = document.createElement("li");
    const info = document.createElement("div");
    const strong = document.createElement("strong"); strong.textContent = k.name;
    const meta = document.createElement("div"); meta.className = "meta";
    meta.textContent = `${k.prefix}...  |  ${t("created")}: ${fmtDate(k.createdAt)}  |  ${t("lastUsed")}: ${k.lastUsed ? fmtDate(k.lastUsed) : t("never")}  |  ${k.uses} ${t("uses")}`;
    info.append(strong, meta);
    const rev = document.createElement("button"); rev.className = "btn"; rev.textContent = t("revoke"); rev.dataset.revoke = k.id;
    li.append(info, rev);
    ul.appendChild(li);
  }
}
$("#open-keys").addEventListener("click", async () => {
  $("#new-key").hidden = true; $("#keys-error").textContent = "";
  $("#example").textContent =
    `curl ${location.origin}/api/call \\\n  -H "Authorization: Bearer tk_YOUR_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"prompt":"Write fizzbuzz in Python"}'\n\n# audio\ncurl ${location.origin}/api/call \\\n  -H "Authorization: Bearer tk_YOUR_KEY" \\\n  -F audio=@question.wav`;
  keysDlg.showModal();
  try { await loadKeys(); } catch (e) { $("#keys-error").textContent = handleError(e); }
});
$("#keys-close").onclick = () => keysDlg.close();

// ---------- Buscar, exportar, ajustes ----------
$("#search").addEventListener("input", renderChats);
const exportBtn = $("#export");
function updateExport() { exportBtn.hidden = !state.chatId; }
exportBtn.addEventListener("click", async () => {
  if (!state.chatId) return;
  try {
    const data = await api(`chats/${state.chatId}`);
    const md = `# ${data.title}\n\n` + data.messages.map((m) => `**${m.role === "user" ? "User" : "TellAI"}**\n\n${m.content}`).join("\n\n---\n\n") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    a.download = (data.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "chat") + ".md";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) { addMsg("assistant", handleError(e), "error-msg"); }
});
// Tema: automatico -> oscuro -> claro
const THEMES = ["auto", "dark", "light"];
function applyTheme(v) {
  if (v === "auto") { delete document.documentElement.dataset.theme; localStorage.removeItem("tellai.theme"); }
  else { document.documentElement.dataset.theme = v; localStorage.setItem("tellai.theme", v); }
  $("#theme span").textContent = `${t("theme")}: ${t("theme_" + v)}`;
}
const curTheme = () => document.documentElement.dataset.theme || "auto";
$("#theme").addEventListener("click", () => applyTheme(THEMES[(THEMES.indexOf(curTheme()) + 1) % 3]));
// Atajos: Ctrl/Cmd+K chat nuevo, "/" enfoca la caja
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (!app.hidden && !document.querySelector("dialog[open]")) newChat(); }
  else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.querySelector("dialog[open]") && !app.hidden) { e.preventDefault(); input.focus(); }
});
const settingsDlg = $("#settings");
$("#open-settings").addEventListener("click", async () => {
  $("#settings-error").textContent = ""; $("#settings-ok").textContent = "";
  settingsDlg.showModal();
  try { $("#instructions").value = (await api("settings")).instructions; } catch (e) { $("#settings-error").textContent = handleError(e); }
});
$("#settings-close").onclick = () => settingsDlg.close();
$("#settings-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#settings-error").textContent = ""; $("#settings-ok").textContent = "";
  try { await api("settings", { method: "PUT", body: { instructions: $("#instructions").value } }); $("#settings-ok").textContent = t("saved"); }
  catch (err) { $("#settings-error").textContent = handleError(err); }
});
$("#key-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("keys", { method: "POST", body: { name: $("#key-name").value } });
    $("#key-name").value = ""; $("#keys-error").textContent = "";
    $("#new-key-value").textContent = data.key;
    $("#new-key").hidden = false;
    await loadKeys();
  } catch (err) { $("#keys-error").textContent = handleError(err); }
});
$("#key-list").addEventListener("click", async (e) => {
  const id = e.target.closest("[data-revoke]")?.dataset.revoke;
  if (!id || !confirm(t("confirmRevoke"))) return;
  try { await api(`keys/${id}`, { method: "DELETE" }); $("#new-key").hidden = true; await loadKeys(); }
  catch (err) { $("#keys-error").textContent = handleError(err); }
});
async function copyText(btn, text) {
  await navigator.clipboard.writeText(text).catch(() => {});
  btn.textContent = t("copied");
  setTimeout(() => (btn.textContent = t("copy")), 1500);
}
$("#copy-key").onclick = (e) => copyText(e.currentTarget, $("#new-key-value").textContent);
$("#copy-example").onclick = (e) => copyText(e.currentTarget, $("#example").textContent);

// ---------- Idioma ----------
for (const sel of [$("#lang"), $("#lang-auth")]) {
  for (const [code, name] of Object.entries(LANGS)) sel.add(new Option(name, code));
  sel.value = getLang();
  sel.addEventListener("change", () => {
    setLang(sel.value);
    $("#lang").value = $("#lang-auth").value = getLang();
    setMode(mode); setBusy(state.busy); input.placeholder = t("placeholder");
    renderChats(); applyTheme(curTheme());
    if (!state.chatId && !log.querySelector(".msg")) showHint();
  });
}

// ---------- Arranque ----------
async function start(user) {
  state.user = user;
  $("#user-name").textContent = user.name;
  app.hidden = false;
  await loadModels();
  newChat();
  try { await loadChats(); } catch (e) { addMsg("assistant", handleError(e), "error-msg"); }
}
(async () => {
  applyI18n();
  applyTheme(curTheme());
  setBusy(false);
  // Vuelta de signInWithRedirect (fallback cuando el popup esta bloqueado)
  if (sessionStorage.getItem("fbRedirect")) {
    sessionStorage.removeItem("fbRedirect");
    try {
      const fb = await loadFirebase();
      const result = await fb.auth.getRedirectResult(fb.fa);
      if (result) return await finishGoogle(fb, result);
    } catch (e) { showAuth(); $("#auth-error").textContent = googleError(e); return; }
  }
  try { await start((await api("auth/me")).user); }
  catch { showAuth(); }
})();
