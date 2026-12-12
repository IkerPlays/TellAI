// Se carga en <head> sin defer: aplica el tema guardado antes de pintar (evita el parpadeo).
(() => {
  try {
    const v = localStorage.getItem("tellai.theme");
    if (v === "light" || v === "dark") document.documentElement.dataset.theme = v;
  } catch {}
})();
