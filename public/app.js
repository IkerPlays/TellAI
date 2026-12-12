import { t, setLang, getLang, LANGS, applyI18n } from "./i18n.js";

const $ = (s) => document.querySelector(s);
const app = $("#app"), log = $("#log"), form = $("#form"), input = $("#input");
const micBtn = $("#mic"), sendBtn = $("#send"), chatsEl = $("#chats"), titleEl = $("#title");
const authDlg = $("#auth"), keysDlg = $("#keys");

const state = { user: null, chats: [], chatId: null, busy: false, abort: null };

// ---------- API ----------
async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(t("err_network"));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(data, res.status);
  return data;
}
function apiError(data, status) {
  const e = new Error((data.code && t(`err_${data.code}`, "")) || t("err_generic"));
  e.status = status;
  e.code = data.code;
  return e;
}
function handleError(e) {
  if (e.status === 401 && state.user) { state.user = null; showAuth(); }
  return e.message;
}

// ---------- Render (Markdown minimo y seguro, solo DOM) ----------
function inline(parent, text) {
  text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).forEach((part) => {
    if (!part) return;
    let el;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      el = document.createElement("code"); el.className = "inline"; el.textContent = part.slice(1, -1);
    } else if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      el = document.createElement("strong"); el.textContent = part.slice(2, -2);
    } else el = document.createTextNode(part);
    parent.appendChild(el);
  });
}
function codeBlock(raw) {
  const m = raw.match(/^```([^\n`]*)\n?([\s\S]*?)(?:```)?$/);
  const wrap = document.createElement("div"); wrap.className = "code";
  const head = document.createElement("div"); head.className = "code-head";
  const lang = document.createElement("span"); lang.textContent = (m?.[1] || "").trim();
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "copy"; btn.dataset.copy = "1"; btn.textContent = t("copy");
  head.append(lang, btn);
  const pre = document.createElement("pre"), code = document.createElement("code");
  code.textContent = (m?.[2] ?? "").replace(/\n$/, "");
  pre.appendChild(code);
  wrap.append(head, pre);
  return wrap;
}
function renderMessage(el, text) {
  const frag = document.createDocumentFragment();
  text.split(/(```[\s\S]*?(?:```|$))/g).forEach((part) => {
    if (!part) return;
    if (part.startsWith("```")) return frag.appendChild(codeBlock(part));
    part.split(/\n{2,}/).forEach((para) => {
      if (!para.trim()) return;
      const p = document.createElement("p"); inline(p, para.replace(/^\n+|\n+$/g, "")); frag.appendChild(p);
    });
  });
  el.replaceChildren(frag);
}
const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 120;
function addMsg(role, text = "", cls = "") {
  log.querySelector(".hint")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${role} ${cls}`.trim();
  renderMessage(el, text);
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}
function showHint() {
  const p = document.createElement("p"); p.className = "hint"; p.textContent = t("hint");
  log.replaceChildren(p);
}
log.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-copy]");
  if (!btn) return;
  await navigator.clipboard.writeText(btn.closest(".code").querySelector("code").textContent).catch(() => {});
  btn.textContent = t("copied");
  setTimeout(() => (btn.textContent = t("copy")), 1500);
});

// ---------- Chats ----------
function renderChats() {
  chatsEl.replaceChildren();
  if (!state.chats.length) {
    const p = document.createElement("p"); p.className = "empty"; p.textContent = t("noChats"); chatsEl.appendChild(p); return;
  }
  for (const c of state.chats) {
    const row = document.createElement("div");
    row.className = `chat-item${c.id === state.chatId ? " active" : ""}`;
    const open = document.createElement("button"); open.className = "open"; open.textContent = c.title; open.dataset.id = c.id;
    const del = document.createElement("button"); del.className = "icon"; del.dataset.del = c.id; del.title = t("deleteChat");
    del.setAttribute("aria-label", t("deleteChat"));
    del.innerHTML = '<svg class="ic"><use href="#i-trash"/></svg>';
    row.append(open, del);
    chatsEl.appendChild(row);
  }
}
chatsEl.addEventListener("click", async (e) => {
  const open = e.target.closest("[data-id]"), del = e.target.closest("[data-del]");
  try {
    if (open) await openChat(open.dataset.id);
    else if (del && confirm(t("confirmDeleteChat"))) {
      await api(`chats/${del.dataset.del}`, { method: "DELETE" });
      state.chats = state.chats.filter((c) => c.id !== del.dataset.del);
      if (state.chatId === del.dataset.del) newChat();
      renderChats();
    }
  } catch (err) { addMsg("assistant", handleError(err), "error-msg"); }
});
async function loadChats() {
  state.chats = (await api("chats")).chats;
  renderChats();
}
async function openChat(id) {
  if (state.busy) return;
  const data = await api(`chats/${id}`);
  state.chatId = id;
  titleEl.textContent = data.title;
  log.replaceChildren();
  data.messages.forEach((m) => addMsg(m.role, m.content));
  renderChats();
  app.classList.remove("open");
}
function newChat() {
  if (state.busy) return;
  state.chatId = null;
  titleEl.textContent = "TellAI";
  showHint();
  renderChats();
  app.classList.remove("open");
  input.focus();
}
$("#new").addEventListener("click", newChat);
$("#menu").addEventListener("click", () => app.classList.toggle("open"));
$("#scrim").addEventListener("click", () => app.classList.remove("open"));

// ---------- Enviar (streaming SSE) ----------
function setBusy(v) {
  state.busy = v;
  sendBtn.innerHTML = `<svg class="ic"><use href="#i-${v ? "stop" : "send"}"/></svg>`;
  sendBtn.title = t(v ? "stop" : "send");
  sendBtn.setAttribute("aria-label", sendBtn.title);
  sendBtn.type = v ? "button" : "submit";
}
async function send(text) {
  text = text.trim();
  if (!text || state.busy) return;
  setBusy(true);
  addMsg("user", text);
  const botEl = addMsg("assistant", "...");
  state.abort = new AbortController();
  let reply = "", raf = 0;
  const paint = () => { raf = 0; const stick = nearBottom(); renderMessage(botEl, reply); if (stick) log.scrollTop = log.scrollHeight; };
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chatId: state.chatId, message: text }),
      signal: state.abort.signal,
    }).catch((e) => { if (e.name === "AbortError") throw e; throw new Error(t("err_network")); });
    if (!res.ok) throw apiError(await res.json().catch(() => ({})), res.status);

    const id = res.headers.get("x-chat-id");
    if (id && id !== state.chatId) {
      state.chatId = id;
      state.chats.unshift({ id, title: text.replace(/\s+/g, " ").slice(0, 60), updatedAt: Date.now() });
      titleEl.textContent = state.chats[0].title;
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
    const cur = state.chats.find((c) => c.id === state.chatId);
    if (cur) { cur.updatedAt = Date.now(); state.chats.sort((a, b) => b.updatedAt - a.updatedAt); renderChats(); }
  } catch (e) {
    cancelAnimationFrame(raf);
    if (e.name === "AbortError") { reply ? paint() : botEl.remove(); }
    else { renderMessage(botEl, handleError(e)); botEl.classList.add("error-msg"); }
  } finally {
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
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
});
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; });

// ---------- Voz: graba -> /api/transcribe -> texto en la caja ----------
let recorder = null;
micBtn.addEventListener("click", async () => {
  if (recorder) return recorder.stop();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return addMsg("assistant", t("micError"), "error-msg"); }
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = async () => {
    stream.getTracks().forEach((tr) => tr.stop());
    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    recorder = null;
    micBtn.classList.remove("rec"); micBtn.title = t("mic"); micBtn.disabled = true;
    input.placeholder = t("transcribing");
    try {
      const res = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": blob.type }, body: blob });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw apiError(data, res.status);
      input.value = `${input.value} ${data.text}`.trim();
      input.dispatchEvent(new Event("input"));
      input.focus();
    } catch (e) { addMsg("assistant", handleError(e), "error-msg"); }
    finally { input.placeholder = t("placeholder"); micBtn.disabled = false; }
  };
  recorder.start();
  micBtn.classList.add("rec"); micBtn.title = t("micStop");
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
function showAuth() { app.hidden = true; setMode(mode); if (!authDlg.open) authDlg.showModal(); }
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
    renderChats();
    if (!state.chatId && !log.querySelector(".msg")) showHint();
  });
}

// ---------- Arranque ----------
async function start(user) {
  state.user = user;
  $("#user-name").textContent = user.name;
  app.hidden = false;
  newChat();
  try { await loadChats(); } catch (e) { addMsg("assistant", handleError(e), "error-msg"); }
}
(async () => {
  applyI18n();
  setBusy(false);
  try { await start((await api("auth/me")).user); }
  catch { showAuth(); }
})();
