// A smoke test: every source file parses, and the local service does the
// three things its security note promises — serves its page (with a token
// baked in), turns away an /api call without that token, and refuses a
// request whose Host is not this computer.
//
// No gateway or magpie install is needed: the service runs against a fresh
// temp config folder, so the gateway read fails quietly (as it does on a
// machine with the gateway down) and the page still comes up.
import { spawnSync } from "node:child_process"
import assert from "node:assert"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import http from "node:http"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

// 1. syntax: each shipped source parses under this node
for (const f of ["index.js", "server.js", "ui.js", "theme.js", "page/open.js"]) {
  const r = spawnSync(process.execPath, ["--check", path.join(root, f)], { encoding: "utf8" })
  assert.strictEqual(r.status, 0, `syntax check failed for ${f}\n${r.stderr}`)
  console.log(`ok  syntax ${f}`)
}

// 2. the service: bring it up on a temp folder and a port of our choosing
const { start } = await import(pathToFileURL(path.join(root, "server.js")).href)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modeldial-smoke-"))
const port = 45000 + Math.floor(Math.random() * 2000)
const base = `http://127.0.0.1:${port}`
start({ directory: dir, options: { port } })

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(base + "/", { headers: { "sec-fetch-dest": "document" } })
      if (r.status === 200) return r
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error("the service did not come up")
}

const page = await waitUp()
const html = await page.text()
console.log("ok  GET / serves the page")
assert.ok(html.includes('name="md-token"'), "the page carries no token meta")
const token = /name="md-token" content="([^"]+)"/.exec(html)?.[1]
assert.ok(token && token !== "__MODELDIAL_TOKEN__", "the token was not baked in")
assert.ok(!html.includes("__MODELDIAL_TOKEN__"), "the token placeholder is still in the page")

// an /api call without the token is turned away
const noToken = await fetch(base + "/api/all")
assert.strictEqual(noToken.status, 401, "an /api call without the token was not refused")
console.log("ok  /api/all without a token → 401")

// with the token it answers (the gateway is down here, which it survives)
const withToken = await fetch(base + "/api/all", { headers: { "x-modeldial-token": token } })
assert.strictEqual(withToken.status, 200, "an /api call with the token was refused")
const body = await withToken.json()
assert.strictEqual(body.ok, true, "the token'd /api/all did not answer ok")
console.log("ok  /api/all with the token → 200")

// the page document goes to a navigation alone: a request carrying an
// Origin (a fetch, a web page) may not read the token out of it
const asFetch = await fetch(base + "/", { headers: { "sec-fetch-dest": "document", origin: "null" } })
assert.strictEqual(asFetch.status, 403, "the page answered a fetch instead of a navigation")
console.log("ok  GET / with an Origin → 403")

// any Host but this computer's is refused (the DNS-rebinding check)
const badHost = await new Promise((resolve, reject) => {
  const req = http.request(
    { host: "127.0.0.1", port, path: "/", method: "GET", headers: { host: "evil.example.com" } },
    (r) => {
      r.resume()
      r.on("end", () => resolve(r.statusCode))
    }
  )
  req.on("error", reject)
  req.end()
})
assert.strictEqual(badHost, 403, "a foreign Host was not refused")
console.log("ok  GET / with a foreign Host → 403")

console.log("\nsmoke: all passed")
process.exit(0)