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
const { start, matchScore, BOARDS, ranked } = await import(pathToFileURL(path.join(root, "server.js")).href)

// a model wears its own version's score or none (matchScore)
const board = ranked(
  [
    ["claude-opus-5", "Claude Opus 5"],
    ["claude-opus-5-5", "Claude Opus 5.5"],
    ["anthropic/claude-opus-5.6", "Claude Opus 5.6"],
    ["claude-haiku-4-5", "Claude Haiku 4.5"],
    ["glm-5.3", "GLM-5.3"],
    ["deepseek-flash", "DeepSeek V4.1 Flash (1017)"],
    ["deepseek-v4.1-flash-1214", "DeepSeek V4.1 Flash (1214)"],
    ["gpt-6-astra", "GPT-6 Astra"],
    ["MiniMax-M78", "MiniMax M4"],
  ].map(([id, name], i) => ({ id, name, score: 90 - i })), // the 1017 one scores higher: the date decides, not the score
  { modelReleaseDates: { "deepseek-flash": "2026-10-17", "deepseek-v4.1-flash-1214": "2026-12-14" } }
)
const without1214 = board.filter((m) => m.id !== "deepseek-v4.1-flash-1214")
for (const [id, want, name = "", on = board] of [
  ["p/claude-opus-4-6", undefined],
  ["p/claude-opus-4-20250514", undefined],
  ["p/claude-opus-4-5-20251101", undefined],
  ["p/claude-sonnet-4-5-20250929", undefined],
  ["p/claude-haiku-4-5-20251001", "claude-haiku-4-5"],
  ["p/haiku-4.5", "claude-haiku-4-5"],
  ["p/lab/claude-opus-5-5[1m]", "claude-opus-5-5"],
  ["p/claude-opus-5-20260724", "claude-opus-5"],
  ["p/claude-opus-5-2026-07-24", "claude-opus-5"],
  ["p/claude-opus-5-6", "anthropic/claude-opus-5.6"],
  ["p/maas/MaaS-Pub-Zhipu-glm-5.3", "glm-5.3"],
  ["p/glm-5.3-air", undefined],
  ["p/glm-5.3-image", undefined],
  ["p/minimax-m4", "MiniMax-M78"],
  ["p/gpt-6-astra-cc-format", "gpt-6-astra"],
  ["p/lab/deepseek-v4.1-flash-1017[1m]", "deepseek-flash"],
  ["p/deepseek-v4.1-flash-20261214", "deepseek-v4.1-flash-1214"],
  ["p/deepseek-v4.1-flash", "deepseek-v4.1-flash-1214"],
  ["p/DeepSeek-Flash", "deepseek-flash"],
  ["p/code/DeepSeek-Flash", "deepseek-v4.1-flash-1214", "DeepSeek-Flash-1214 · MiniMax Code › acct"],
  ["p/code/DeepSeek-Flash", undefined, "DeepSeek-Flash-1214 · MiniMax Code › acct", without1214],
  ["p/deepseek-v4.1-flash-0910", undefined],
]) assert.strictEqual(matchScore({ id, name }, on)?.id, want, `matching ${id} (${name})`)
console.log("ok  models match their own version only")

// each board reads the fields its own page on modeldial reads
const about = {
  hiddenModelIds: ["hid"],
  snapshot: {
    published_at: "2026-12-23T00:00:00Z",
    entries: [
      { candidate_id: "c:a:max", model_id: "a", reasoning_effort: "max", overall_score: 70, backend_score: 60, frontend_score: 80, mainline_closure_score: 90, knowledge_score: 10, aesthetic_score: 50, maintainability_score: 55 },
      { candidate_id: "c:hid:max", model_id: "hid", reasoning_effort: "max", overall_score: 99 },
    ],
  },
  metrics: { "c:a:max": { overall: { elapsed_ms: 1000, estimated_api_cost_usd: 2 }, frontend: { output_speed: { tokens_per_second: 50 } } } },
  autonomousExecution: { published_at: "x", rows: [{ model_id: "a", display_name: "A", reasoning_effort: "max", summary: { score: 60, subaxes: { delivery: { score: 1 }, resilience: { score: 2 }, verification: { score: 3 }, risk_handling: { score: 4 }, execution_economy: { score: 5 } } }, insights: { total_elapsed_seconds: 9, total_cost_usd: 1 } }] },
}
const coding = BOARDS.coding.read(about).entries
assert.deepStrictEqual(coding.map((e) => e.id), ["a"], "a hidden model was listed")
assert.strictEqual(coding[0].axes.delivery, 90, "delivery is not the mainline closure score")
assert.strictEqual(coding[0].tps, 50)
const auto = BOARDS.autonomous.read(about).entries[0]
assert.deepStrictEqual(auto.axes, { goal: 1, resilience: 2, verification: 3, risk: 4, steps: 5 })
assert.strictEqual(auto.ms, 9000)
const facts = BOARDS.facts.read({ rows: [
  { model_id: "a", status: "ranked", score: 90, subaxes: { source_fidelity: { score: 8 }, constraint_adherence: { score: 9 } }, breakdown: { claimed_delivery_pass_rate: 1, closure_score_index: 2, diagnostic_evidence_rate: 3 } },
  { model_id: "b", status: "incomplete", score: 99 },
] }).entries
assert.strictEqual(facts.length, 1, "an unranked model was listed")
assert.deepStrictEqual(facts[0].axes, { claims: 1, closeout: 2, grounds: 3, fidelity: 8, held: 9 })
assert.strictEqual(BOARDS.writing.read({ rows: [{ model_id: "a", summary: { score: 5, subaxes: { 语义与事实: { score: 7 } } } }] }).entries[0].axes.semantics, 7)
assert.throws(() => BOARDS.writing.read({ rows: [] }), "a board with no rows passed for data")
console.log("ok  each board is read by its own fields")

// a model ranks by its best effort and keeps the others, best first
const tiered = ranked(
  [
    { id: "a", effort: "low", score: 40, axes: {}, cost: 1 },
    { id: "a", effort: "max", score: 70, axes: {}, cost: 9 },
    { id: "b", effort: "", score: 60, axes: {} },
    { id: "a", effort: "high", score: 65, axes: {}, cost: 5 },
  ],
  { effortDisplayNames: { a: { low: "light" } } }
)
assert.deepStrictEqual(tiered.map((m) => [m.id, m.rank, m.score, m.effort]), [["a", 1, 70, "max"], ["b", 2, 60, ""]])
assert.deepStrictEqual(tiered[0].others.map((t) => [t.effortName, t.score, t.cost]), [["high", 65, 5], ["light", 40, 1]])
assert.deepStrictEqual(tiered[1].others, [])
console.log("ok  every effort's scores are kept, the best one ranks")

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