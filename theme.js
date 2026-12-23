// the window's colours, fonts and dark flag, as the bootstrap carried them
// (page/open.js): set before anything paints, so the page never flashes
// another theme. Fallbacks are magpie's own light palette (app.css).
(() => {
  const q = new URLSearchParams(location.search)
  const dark = q.get("dark") === "1"
  if (dark) document.documentElement.dataset.dark = "1"
  try {
    const T = JSON.parse(q.get("t") || "{}")
    for (const k of Object.keys(T)) if (typeof T[k] === "string" && T[k]) document.documentElement.style.setProperty("--mg-" + k, T[k])
  } catch { /* the fallbacks stand */ }
})()
