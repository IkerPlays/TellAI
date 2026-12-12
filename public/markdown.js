// Markdown -> DOM, sin innerHTML (seguro por construcción: todo el texto entra con textContent).
// Soporta: negrita, cursiva, negrita+cursiva, tachado, codigo en linea, enlaces (solo http/https/mailto),
// URLs sueltas, titulos, listas (anidadas, numeradas y de tareas), citas, lineas horizontales y tablas (con alineacion).
// Los bloques de codigo con ``` los gestiona quien llama (renderMarkdown recibe `makeCode`).

const INLINE = new RegExp(
  [
    "(`[^`\\n]+`)", // 1 codigo
    "(\\*\\*\\*(?=\\S)[^\\n]+?\\*\\*\\*)", // 2 negrita + cursiva
    "(\\*\\*(?=\\S)[^\\n]+?\\*\\*)", // 3 negrita
    "(__(?=\\S)[^\\n]+?__)", // 4 negrita _
    "(~~(?=\\S)[^\\n]+?~~)", // 5 tachado
    "(\\[[^\\]\\n]+\\]\\((?:https?:\\/\\/|mailto:)[^)\\s]+\\))", // 6 enlace
    "(https?:\\/\\/[^\\s<>\\]]*[^\\s<>\\].,;:!?'\")])", // 7 URL suelta
    "(\\*(?=[^\\s*])[^*\\n]+?\\*)", // 8 cursiva
    "(_(?=[^\\s_])[^_\\n]+?_)", // 9 cursiva _
    "(\\\\[\\\\`*_{}\\[\\]()#+\\-.!~|>])", // 10 caracter escapado
  ].join("|"),
  "g",
);

function link(parent, href, label) {
  const a = document.createElement("a");
  a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer nofollow";
  if (label === null) a.textContent = href; else inline(a, label);
  parent.appendChild(a);
}

export function inline(parent, text) {
  let last = 0, m;
  const re = new RegExp(INLINE.source, "g"); // propia por llamada: inline() es recursiva
  while ((m = re.exec(text))) {
    const s = m[0], end = m.index + s.length;
    // Comprobaciones que antes hacian los lookbehind (no los usamos: Safari < 16.4 no los soporta y rompia toda la app)
    const bad = ((m[2] || m[3] || m[4] || m[5] || m[8] || m[9]) && /\s$/.test(s.slice(1, -1)))
      || ((m[4] || m[9]) && (/\w/.test(text[m.index - 1] || "") || /\w/.test(text[end] || "")));
    if (bad) { re.lastIndex = m.index + 1; continue; }
    if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    last = end;
    let el;
    if (m[1]) { el = document.createElement("code"); el.className = "inline"; el.textContent = s.slice(1, -1); }
    else if (m[2]) { el = document.createElement("strong"); const i = document.createElement("em"); inline(i, s.slice(3, -3)); el.appendChild(i); }
    else if (m[3] || m[4]) { el = document.createElement("strong"); inline(el, s.slice(2, -2)); }
    else if (m[5]) { el = document.createElement("del"); inline(el, s.slice(2, -2)); }
    else if (m[6]) { const k = s.indexOf("]("); link(parent, s.slice(k + 2, -1), s.slice(1, k)); continue; }
    else if (m[7]) { link(parent, s, null); continue; }
    else if (m[8] || m[9]) { el = document.createElement("em"); inline(el, s.slice(1, -1)); }
    else { parent.appendChild(document.createTextNode(s[1])); continue; }
    parent.appendChild(el);
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}

const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^ {0,3}>\s?(.*)$/;
const TSEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

const splitRow = (line) => {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells = []; let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; }
    else if (s[i] === "|") { cells.push(cur.trim()); cur = ""; }
    else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
};
const isTableStart = (lines, i) => lines[i].includes("|") && i + 1 < lines.length && lines[i + 1].includes("-") && TSEP.test(lines[i + 1]) && splitRow(lines[i]).length >= 2;
const startsBlock = (lines, i) => HEADING.test(lines[i]) || HR.test(lines[i]) || QUOTE.test(lines[i]) || LIST.test(lines[i]) || isTableStart(lines, i);

function table(lines, i) {
  const head = splitRow(lines[i]);
  const aligns = splitRow(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""));
  const wrap = document.createElement("div"); wrap.className = "table-wrap";
  const tb = document.createElement("table");
  const mk = (tag, cells, parent) => {
    const tr = document.createElement("tr");
    head.forEach((_, k) => {
      const c = document.createElement(tag);
      if (aligns[k]) c.style.textAlign = aligns[k];
      inline(c, cells[k] ?? "");
      tr.appendChild(c);
    });
    parent.appendChild(tr);
  };
  const th = document.createElement("thead"), tbody = document.createElement("tbody");
  mk("th", head, th);
  let j = i + 2;
  while (j < lines.length && lines[j].trim() && lines[j].includes("|")) { mk("td", splitRow(lines[j]), tbody); j++; }
  tb.append(th, tbody); wrap.appendChild(tb);
  return [wrap, j];
}

function list(lines, i) {
  const items = [];
  let j = i;
  while (j < lines.length) {
    const m = lines[j].match(LIST);
    if (m && !HR.test(lines[j])) { items.push({ indent: m[1].replace(/\t/g, "    ").length, ordered: /\d/.test(m[2]), text: m[3], extra: [] }); j++; }
    else if (items.length && lines[j].trim() && /^\s{2,}\S/.test(lines[j]) && !startsBlock(lines, j)) { items.at(-1).extra.push(lines[j].trim()); j++; } // continuacion
    else break;
  }
  const root = document.createDocumentFragment();
  const stack = []; // { indent, el }
  for (const it of items) {
    while (stack.length && it.indent < stack.at(-1).indent) stack.pop();
    if (!stack.length || it.indent > stack.at(-1).indent) {
      const el = document.createElement(it.ordered ? "ol" : "ul");
      const host = stack.length ? stack.at(-1).el.lastElementChild || stack.at(-1).el : root;
      host.appendChild(el);
      stack.push({ indent: it.indent, el });
    }
    const li = document.createElement("li");
    let text = [it.text, ...it.extra].join("\n");
    const task = text.match(/^\[([ xX])\]\s+/);
    if (task) { const cb = document.createElement("input"); cb.type = "checkbox"; cb.disabled = true; cb.checked = task[1] !== " "; li.appendChild(cb); text = text.slice(task[0].length); li.className = "task"; }
    text.split("\n").forEach((ln, k) => { if (k) li.appendChild(document.createElement("br")); inline(li, ln); });
    stack.at(-1).el.appendChild(li);
  }
  return [root, j];
}

/** Renderiza texto Markdown (sin bloques ```) dentro de `parent`. */
export function renderBlocks(parent, text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = line.match(HEADING))) {
      const h = document.createElement("h" + Math.min(6, m[1].length + 2)); inline(h, m[2]); parent.appendChild(h); i++;
    } else if (HR.test(line)) { parent.appendChild(document.createElement("hr")); i++; }
    else if (QUOTE.test(line)) {
      const q = [];
      while (i < lines.length && QUOTE.test(lines[i])) { q.push(lines[i].match(QUOTE)[1]); i++; }
      const bq = document.createElement("blockquote"); renderBlocks(bq, q.join("\n")); parent.appendChild(bq);
    } else if (isTableStart(lines, i)) { const [el, j] = table(lines, i); parent.appendChild(el); i = j; }
    else if (LIST.test(line)) { const [el, j] = list(lines, i); parent.appendChild(el); i = j; }
    else {
      const p = document.createElement("p"); let first = true;
      while (i < lines.length && lines[i].trim() && (first || !startsBlock(lines, i))) {
        if (!first) p.appendChild(document.createElement("br"));
        inline(p, lines[i].replace(/\s+$/, "")); first = false; i++;
      }
      parent.appendChild(p);
    }
  }
}

/** Texto completo con bloques ``` (makeCode(raw) -> Node) */
export function renderMarkdown(parent, text, makeCode) {
  text.split(/(```[\s\S]*?(?:```|$))/g).forEach((part) => {
    if (!part) return;
    if (part.startsWith("```")) parent.appendChild(makeCode(part));
    else renderBlocks(parent, part);
  });
}

/** Texto plano para leer en voz alta: sin marcas de Markdown ni codigo. */
export function plainText(raw) {
  return raw
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, " ")
    .replace(/^\s*\||\|\s*$/gm, "")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/\*\*\*|\*\*|__|~~|\*/g, "")
    .replace(/(^|\W)_+|_+(?=\W|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
