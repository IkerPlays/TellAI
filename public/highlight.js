// Resaltado de sintaxis minimo (sin dependencias, sin innerHTML): un tokenizador por regex que cubre lo comun en
// JS/TS, Python, JSON, shell, CSS/HTML, SQL, Go, Rust, C-like. Devuelve nodos DOM con clases .tok-*.
const KW = {
  js: "async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield interface type enum implements public private protected readonly as namespace declare abstract",
  py: "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self cls",
  sh: "if then else elif fi for while do done case esac function in return export local echo cd ls cat grep sed awk curl npm npx git sudo apt pip docker",
  sql: "select from where insert into values update set delete create table drop alter join left right inner outer on group by order having limit offset as and or not null primary key foreign references index distinct union all",
  go: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
  rs: "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while",
  c: "auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while class public private protected namespace using template new delete try catch throw virtual override final nullptr bool string",
  css: "important",
};
const LIT = /^(true|false|null|undefined|None|True|False|NaN|nil|NULL|Infinity)$/;
const FAMILY = { javascript: "js", js: "js", jsx: "js", ts: "js", tsx: "js", typescript: "js", mjs: "js", json: "js", python: "py", py: "py", bash: "sh", sh: "sh", shell: "sh", zsh: "sh", console: "sh",
  sql: "sql", go: "go", golang: "go", rust: "rs", rs: "rs", c: "c", cpp: "c", "c++": "c", java: "c", cs: "c", csharp: "c", kotlin: "c", swift: "c", php: "c", css: "css", scss: "css", html: "html", xml: "html", svg: "html", yaml: "yaml", yml: "yaml" };
const sets = Object.fromEntries(Object.entries(KW).map(([k, v]) => [k, new Set(v.split(" "))]));

const COMMENT = { js: "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)", c: "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)", go: "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)", rs: "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)",
  css: "\\/\\*[\\s\\S]*?(?:\\*\\/|$)", py: "#[^\\n]*", sh: "#[^\\n]*", yaml: "#[^\\n]*", sql: "--[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)", html: "<!--[\\s\\S]*?(?:-->|$)" };
const STRING = "\"(?:\\\\.|[^\"\\\\\\n])*\"?|'(?:\\\\.|[^'\\\\\\n])*'?|`(?:\\\\.|[^`\\\\])*`?";

const cache = {};
function regexFor(fam) {
  return (cache[fam] ??= new RegExp(`(${COMMENT[fam] || "$^"})|(${STRING})|(\\b0x[\\da-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b)|(<\\/?[A-Za-z][\\w:-]*|\\/?>)|([A-Za-z_$][\\w$]*)(\\s*\\()?`, "g"));
}

export function highlight(code, lang) {
  const fam = FAMILY[String(lang || "").toLowerCase().trim().split(/\s/)[0]];
  const frag = document.createDocumentFragment();
  if (!fam || code.length > 20000) { frag.appendChild(document.createTextNode(code)); return frag; }
  const re = regexFor(fam), kw = sets[fam] || sets.js;
  const put = (text, cls) => {
    if (!cls) return frag.appendChild(document.createTextNode(text));
    const s = document.createElement("span"); s.className = "tok-" + cls; s.textContent = text; frag.appendChild(s);
  };
  let last = 0, m;
  while ((m = re.exec(code))) {
    if (m[0] === "") { re.lastIndex++; continue; }
    if (m.index > last) put(code.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) put(m[1], "c");
    else if (m[2]) put(m[2], "s");
    else if (m[3]) put(m[3], "n");
    else if (m[4]) put(m[4], "t");
    else if (m[5]) {
      const w = m[5];
      if (LIT.test(w)) put(w, "n");
      else if (kw.has(w) || (fam === "sql" && kw.has(w.toLowerCase()))) put(w, "k");
      else if (m[6] && fam !== "css") put(w, "f");
      else put(w);
      if (m[6]) put(m[6]);
    }
  }
  if (last < code.length) put(code.slice(last));
  return frag;
}
