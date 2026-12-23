// The window's page frame can reach no network (connect-src 'none'), and
// its files may load no inline script (magpie's page policy allows only the
// folder's own files: "脚本必须是文件"), so this bootstrap only waits for
// the bridge, then jumps the frame into the plugin's own service:
//
//   magpie.service  magpie web proxies the service under this page's own
//                   token, same origin (a https page is never sent to a
//                   plain http loopback there)
//   127.0.0.1:<port>  the desktop window, where the service is this
//                   computer's own
//
// The port is the one package.json's magpie.page.service names (3477), or
// the plugin's "port" option — magpie hands the host that value, moved to a
// free port where a command serves no pages, so this reads the same option
// the host does.
(async () => {
  await magpie.ready
  const opts = (await magpie.options.get().catch(() => null)) || {}
  // the port option as a number alone: a stray "true" or a word is no port
  const raw = opts.port
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim())
  const port = Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 3477
  const t = magpie.theme || {}
  if (/^zh/i.test(t.lang || "")) document.getElementById("say").textContent = "正在打开 Modeldial…"
  // the window's own colours and fonts, so the service's page reads as
  // magpie draws it (the bridge's tokens, pagebridge.js)
  const q =
    "dark=" + (t.dark ? "1" : "0") +
    "&lang=" + encodeURIComponent(t.lang || "en") +
    "&t=" + encodeURIComponent(JSON.stringify(t.tokens || {}))
  const base = magpie.service || "http://127.0.0.1:" + port + "/"
  location.replace(base + (base.includes("?") ? "&" : "?") + q)
})()