// Modeldial's local service: the page magpie serves in its window navigates
// its frame here (page/open.js), because a magpie page's own frame can
// reach no network and its reads carry no model list.
//
// The service is declared in package.json's magpie.page.service {port,
// option}. magpie runs it through this plugin's host entry (index.js), so
// the config folder and the options come from magpie (not from a guessed
// cwd or plugins.json), and:
//
//   desktop   the page goes to 127.0.0.1:<port> itself
//   magpie web  magpie proxies 127.0.0.1:<port> under the page's token
//
// It serves, from disk on each request:
//
//   /            the UI (ui.html), this run's one-time token baked in
//   /icon/<name> a maker's icon, fetched from modeldial.com and cached
//   /api/all     every provider's models, read from magpie's own files
//   /api/scores  those mapped to modeldial.com's leaderboard
//   /api/pick    switch a model on or off through magpie's own CLI
//
// Only the page this service served may call /api: the token is baked into
// that document, and "/" goes to a navigation alone (a fetch carries an
// Origin, null included, and could read the token out of the page). The
// gateway takes a loopback request without a key; any other Host is refused
// (the DNS-rebinding check magpie's own proxy names).
import http from "node:http"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

const DEFAULT_PORT = 3477 // package.json's magpie.page.service.port
const DEFAULT_GATEWAY_PORT = 3425
const here = path.dirname(fileURLToPath(import.meta.url))

let server = null // the running service, or null
let serving = 0 // the port it serves on
let serviceToken = "" // this run's page token: the document it served is its only holder
const TOKEN_HEADER = "x-modeldial-token"

// portOf is v as a TCP port, 0 for anything else (as plugin/page.go's is)
function portOf(v) {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v.trim()) : v
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 0
}

// sameToken is a request's token against this run's, in constant time
function sameToken(given) {
  const a = Buffer.from(String(given || ""))
  const b = Buffer.from(serviceToken)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// gatewayPort is where the gateway listens: MAGPIE_ADDR's port, else the
// port in settings.json (magpie's config folder, input.directory), else
// the default (settings.GatewayAddr)
function gatewayPort(directory) {
  const m = /:(\d+)$/.exec(process.env.MAGPIE_ADDR || "")
  if (m) return Number(m[1])
  try {
    const s = JSON.parse(fs.readFileSync(path.join(directory, "settings.json"), "utf8"))
    const p = portOf(s.port)
    if (p) return p
  } catch {
    // no settings yet: the default
  }
  return DEFAULT_GATEWAY_PORT
}

// readProviderNames is each provider's display name from providers.json,
// keyed by id, read on each call: the Providers page rewrites the file
function readProviderNames(directory) {
  const names = new Map()
  try {
    const pj = JSON.parse(fs.readFileSync(path.join(directory, "providers.json"), "utf8"))
    for (const p of Array.isArray(pj.providers) ? pj.providers : []) {
      if (p?.id) names.set(String(p.id), String(p.name || "").trim())
    }
  } catch {
    // no providers.json yet
  }
  return names
}

// gatewayModels is the page's model list: the gateway's own /v1/models,
// each row the id agents ask for and the label their lists call it by —
// with the provider's name appended where the label has none of its own,
// as every provider's own list reads (both views look alike then). Rows
// under group/ (the user's routing groups) or auto/ (the ones magpie
// finds) are routing groups, not models: group says so, and neither view
// lists them.
async function gatewayModels(directory) {
  const port = gatewayPort(directory)
  const res = await fetch(`http://127.0.0.1:${port}/v1/models`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`the gateway answered ${res.status} for its model list`)
  const body = await res.json()
  // 200 with no list is no answer: a shape read as "no models" would show
  // the whole table switched off instead of saying the gateway is unreadable
  if (!body || !Array.isArray(body.data)) throw new Error("the gateway answered with no model list")
  const names = readProviderNames(directory)
  const models = body.data
    .map((m) => {
      const id = String(m?.id ?? "")
      const label = String(m?.magpie_label ?? "")
      const pid = id.split("/")[0]
      const tail = id.includes("/") && !label.includes("·") ? " · " + (names.get(pid) || pid) : ""
      return {
        id,
        name: label + tail,
        group: id.startsWith("group/") || id.startsWith("auto/"),
      }
    })
    .filter((m) => m.id)
  return { gateway: `http://127.0.0.1:${port}`, count: models.length, models }
}

// ---- every provider's models, without the gateway ----
//
// GET /api/all lists every model of every provider magpie has, read from
// its own files (under the same user, as the service runs for it):
//
//   <cache>/magpie/models/<provider>.json   the vendor list last fetched
//                                           ({fetched, base, models[{ID…}]});
//                                           an @hash suffix is a second
//                                           account of the same provider
//   <config>/plugin-providers.json          each plugin provider's own list
//   <config>/providers.json                 which provider exists and the
//                                           picks made of it
//
// A cache file of a provider magpie no longer has is left out, and a
// plugin provider's own list wins over a fetched one (it is the live
// source). Providers never fetched (their list is models.dev's) are left
// out: their cache is the shared catalog, not a provider's own file.

// modelsDir is where magpie keeps the per-provider lists, by the same rule
// appdir.Cache() uses: XDG_CACHE_HOME (an absolute one) else ~/.cache/magpie,
// and <config>/cache for a portable magpie (its config folder is its root).
// The first one that exists wins, so a portable install and a plain one are
// both read where magpie writes them.
function modelsDir(directory) {
  const roots = []
  const x = process.env.XDG_CACHE_HOME
  if (x && path.isAbsolute(x)) roots.push(path.join(x, "magpie"))
  if (directory) roots.push(path.join(directory, "cache"))
  if (os.homedir()) roots.push(path.join(os.homedir(), ".cache", "magpie"))
  for (const r of roots) {
    const d = path.join(r, "models")
    try {
      if (fs.statSync(d).isDirectory()) return d
    } catch {
      // not there: the next
    }
  }
  return roots.length ? path.join(roots[roots.length - 1], "models") : ""
}

function allModels(directory) {
  // the providers magpie shows (providers.json's hidden ones are removed
  // subscriptions: antigravity after a cancel, workbuddy never used);
  // only theirs are listed, so no signed-out plugin's placeholder models
  // ("Default", "标准") mix in
  const names = new Map() // provider id → its display name
  const allowed = new Set() // the visible providers
  try {
    const pj = JSON.parse(fs.readFileSync(path.join(directory, "providers.json"), "utf8"))
    for (const p of Array.isArray(pj.providers) ? pj.providers : []) {
      if (!p?.id || p.hidden) continue
      const id = String(p.id)
      allowed.add(id)
      names.set(id, String(p.name || "").trim())
    }
  } catch {
    // no providers.json yet: no providers
  }
  const lists = new Map() // provider id → [{id, name, free}]
  const pluginOwned = new Set() // providers whose own list wins over fetched ones
  try {
    const pp = JSON.parse(fs.readFileSync(path.join(directory, "plugin-providers.json"), "utf8"))
    for (const e of Array.isArray(pp) ? pp : []) {
      if (!e?.id || !allowed.has(String(e.id)) || !Array.isArray(e.models)) continue
      const arr = []
      for (const m of e.models) {
        const id = String(m?.id ?? "")
        if (id) arr.push({ id, name: String(m?.name ?? ""), free: m?.free === true })
      }
      lists.set(String(e.id), arr)
      pluginOwned.add(String(e.id))
    }
  } catch {
    // no plugin providers yet
  }
  const mdl = modelsDir(directory)
  let files = []
  try {
    files = mdl ? fs.readdirSync(mdl).filter((f) => f.endsWith(".json")) : []
  } catch {
    // no fetched lists yet
  }
  for (const f of files) {
    const id = f.replace(/\.json$/i, "").replace(/@[0-9a-f]+$/i, "")
    if (!allowed.has(id) || pluginOwned.has(id)) continue // hidden providers, and the plugin's own list, left out
    let j
    try {
      j = JSON.parse(fs.readFileSync(path.join(mdl, f), "utf8"))
    } catch {
      continue
    }
    const arr = lists.get(id) || []
    const seen = new Set(arr.map((m) => m.id))
    for (const m of Array.isArray(j.models) ? j.models : []) {
      const mid = String(m?.ID ?? m?.id ?? "")
      if (mid && !seen.has(mid)) {
        seen.add(mid)
        // its vendor lists it at $0: free as magpie's own chips read it
        const pr = m?.Price
        const zero = !!pr && ["input", "output", "cache_read", "cache_write"].every((k) => Number(pr[k] ?? 0) === 0)
        arr.push({ id: mid, name: String(m?.Name ?? m?.name ?? ""), free: zero })
      }
    }
    lists.set(id, arr)
  }
  const models = []
  for (const [pid, arr] of lists) {
    const pn = names.get(pid) || pid
    for (const m of arr) {
      const label = (m.name && m.name !== m.id ? m.name : m.id) + " · " + pn
      models.push({ id: pid + "/" + m.id, name: label, group: false, free: m.free === true })
    }
  }
  return { count: models.length, models }
}

// ---- picking a model, through magpie's own CLI ----
//
// POST /api/pick?provider=&model=&on=1|0 runs magpie's own picking command
// — magpie provider models <provider> +<model> / -<model> — so the picks
// are written the way magpie writes them (its file lock, and the app sees
// them on its next request: hold.go drops what a CLI wrote). The write
// runs one at a time (serialPick), what it did is read back from the
// gateway (servedNow), and it is the page's own by its token, a POST.

const magpieClean = (s) => {
  s = String(s || "").replace(/\s+/g, " ").trim()
  return s.length > 400 ? s.slice(0, 400) + "…" : s
}

// redactMagpie is what a command said with anything that must not leave
// the process taken out: a header or key it may echo back
const redactMagpie = (s) =>
  magpieClean(String(s || "").replace(/(authorization|api[-_ ]?key|bearer|token|secret)\s*[:=]\s*\S+/gi, "$1: [redacted]"))

// magpieBins is the order the magpie command is looked for in, the most
// likely first: the wrapper or app that named itself (MAGPIE_EXECUTABLE),
// the binary beside this host (magpie runs the host as its own child), the
// PATH's (install.sh's link lives in ~/.local/bin on a Mac), MAGPIE_BIN_DIR,
// then the platform's install path. It is only ever started with fixed
// arguments and a validated provider/model, never a shell.
function magpieBins() {
  const out = []
  const add = (p) => {
    if (p && !out.includes(p)) out.push(p)
  }
  add(process.env.MAGPIE_EXECUTABLE)
  const exe = process.execPath || ""
  if (exe) add(path.join(path.dirname(exe), process.platform === "win32" ? "magpie.exe" : "magpie"))
  add("magpie")
  add(path.join(process.env.MAGPIE_BIN_DIR || "", process.platform === "win32" ? "magpie.exe" : "magpie"))
  if (process.platform === "win32") {
    const la = process.env.LOCALAPPDATA
    if (la) add(path.join(la, "Programs", "magpie", "magpie.exe"))
  } else if (process.platform === "darwin") {
    add("/Applications/magpie.app/Contents/MacOS/magpie")
    add("/Applications/Magpie.app/Contents/MacOS/magpie")
    const home = os.homedir()
    if (home) add(path.join(home, "Applications", "magpie.app", "Contents", "MacOS", "magpie"))
  }
  return out
}

function runMagpie(args) {
  return new Promise((resolve) => {
    const bins = magpieBins()
    let i = 0
    const attempt = () => {
      if (i >= bins.length) {
        resolve({ ok: false, error: "the magpie command wasn't found" })
        return
      }
      const bin = bins[i++]
      let settled = false
      const p = spawn(bin, args, { windowsHide: true })
      let out = "", err = ""
      // a runaway log isn't kept whole: only the tail can say why it failed
      const keep = (s) => (s.length > 16e3 ? s.slice(-16e3) : s)
      const t = setTimeout(() => {
        p.kill()
        settled = true
        resolve({ ok: false, error: "the magpie command timed out" })
      }, 20000)
      p.stdout.on("data", (d) => (out = keep(out + d)))
      p.stderr.on("data", (d) => (err = keep(err + d)))
      p.on("error", () => {
        // this attempt never started: its close (if any) must not settle the
        // attempt the next candidate runs
        if (settled) return
        settled = true
        clearTimeout(t)
        attempt()
      })
      p.on("close", (code) => {
        clearTimeout(t)
        if (settled) return
        settled = true
        if (code === 0) resolve({ ok: true })
        else resolve({ ok: false, error: redactMagpie(err || out) || `the magpie command exited ${code}` })
      })
    }
    attempt()
  })
}

// a pick is one read-edit-save of providers.json in the CLI: two at once
// can each compute from the same old set, so this service runs them one
// after another (another process's write stays the CLI's own to keep safe)
let pickChain = Promise.resolve()
function serialPick(args) {
  const p = pickChain.then(() => runMagpie(args))
  pickChain = p.then(() => {}, () => {})
  return p
}

// servedNow answers whether the gateway serves a model at this moment, for
// what a pick just wrote: true, false, or null when it can't tell (down).
// A naked-ID gateway lists a bare id, so both forms answer
async function servedNow(directory, pid, mid) {
  try {
    const res = await fetch(`http://127.0.0.1:${gatewayPort(directory)}/v1/models`, { signal: AbortSignal.timeout(2500) })
    if (!res.ok) return null
    const body = await res.json()
    if (!body || !Array.isArray(body.data)) return null
    for (const m of body.data) {
      const id = String(m?.id ?? "")
      if (id === pid + "/" + mid || id === mid) return true
    }
    return false
  } catch {
    return null
  }
}

// pickedNow is whether providers.json holds mid among pid's picks, or null
// when that can't be told from the file. The CLI's exit code is not the
// answer: on Windows the desktop app hands a command to the running
// instance and its own process exits with a code of its own (-4058 among
// them) after the write landed, so what the file holds is read back.
//
// Only an explicit, non-empty list answers: a provider with no list means
// "the preset's picks, or everything the vendor lists when that list is
// short" (provider.go's Models), or patterns that match models as they are
// read — none of which this file alone can settle. Select none does.
function pickedNow(directory, pid, mid) {
  try {
    const pj = JSON.parse(fs.readFileSync(path.join(directory, "providers.json"), "utf8"))
    for (const p of Array.isArray(pj.providers) ? pj.providers : []) {
      if (String(p?.id) !== pid) continue
      if (p.noModels === true) return false // Select none: nothing is served
      if (Array.isArray(p.models) && p.models.length) return p.models.some((m) => String(m) === mid)
      return null // preset / everything / pattern picks: not knowable here
    }
    return null
  } catch {
    return null
  }
}

// pickedSoon is pickedNow for a write just asked for: the command may have
// exited before the app it handed the work to finished writing, so it is
// read a few times, a moment apart, before the answer is taken as no.
async function pickedSoon(directory, pid, mid, want, tries = 6) {
  let now = pickedNow(directory, pid, mid)
  for (let i = 0; i < tries && now !== want; i++) {
    await new Promise((r) => setTimeout(r, 250))
    now = pickedNow(directory, pid, mid)
  }
  return now
}

// ---- modeldial scores ----
//
// GET /api/scores maps each gateway model to modeldial.com's leaderboards
// (BOARDS below) and hands the page {boards: {<board>: {published, total,
// scores: {modelId: {match, name, score, rank, effort, effortName, axes,
// ms, cost, tps, others, release, isNew, icon} | null}} | {error}}}: the best
// of a model's reasoning efforts on that board, its others (the same
// figures each, best first), and its rank on the whole board. Both sides
// are tokenized (lowercase, split at letters/digits), and matchScore below
// says when two names are one model: the version, the tier words and any
// snapshot date must agree, and so must every word that isn't a mere
// maker's name or release note. Names are
// matched too (display names carry versions ids lack: "DeepSeek V4.1
// Flash (1017)" for deepseek-flash), and the whole tail after each slash
// is tried, since relays namespace their ids.

const MODELDIAL_URL = "https://modeldial.com/data/overview.json"
const MODELDIAL_SITE = "https://modeldial.com/"
const MODELDIAL_ASSETS = "https://modeldial.com/overview/assets/"
const MODELDIAL_TTL = 10 * 60e3

// The site draws each model with its maker's icon from its assets, at the
// very file it is served under there (qwen-lobe.svg, but meta-mono-lobe.svg,
// longcat-mono.svg, mimo-official.png: the names differ per maker, read off
// the site's own page). The overview data names no maker, so one is read
// off the model: the id's prefix when it is a known maker
// ("anthropic/claude-fable-5.2"), else the family its id or display name
// reads of. A name with no maker, or a load that fails, falls back to its
// first letter in a circle, drawn by the page.
const PREFIX_ICONS = {
  anthropic: "anthropic-lobe.svg", openai: "openai-lobe.svg", google: "google-lobe.svg",
  qwen: "qwen-lobe.svg", deepseek: "deepseek-lobe.svg", zhipu: "zhipu-lobe.svg",
  moonshot: "moonshot-lobe.svg", minimax: "minimax-lobe.svg", hunyuan: "hunyuan-lobe.svg",
  meta: "meta-mono-lobe.svg", xai: "xai-lobe.svg", doubao: "doubao-lobe.svg",
  nvidia: "nvidia-lobe.svg", baidu: "ernie-mono.svg",
}
const ICON_RULES = [
  [/claude|fable|opus|sonnet|haiku/i, "anthropic-lobe.svg"],
  [/gpt/i, "openai-lobe.svg"],
  [/gemini|gemma/i, "google-lobe.svg"],
  [/qwen/i, "qwen-lobe.svg"],
  [/glm/i, "zhipu-lobe.svg"],
  [/deepseek/i, "deepseek-lobe.svg"],
  [/^k3|kimi|moonshot/i, "moonshot-lobe.svg"],
  [/minimax|^m3([.-]|$)/i, "minimax-lobe.svg"],
  [/grok/i, "xai-lobe.svg"],
  [/hy4|hunyuan/i, "hunyuan-lobe.svg"],
  [/doubao|seed-/i, "doubao-lobe.svg"],
  [/nemotron/i, "nvidia-lobe.svg"],
  [/muse|llama/i, "meta-mono-lobe.svg"],
  [/ernie|baidu/i, "ernie-mono.svg"],
  [/stepfun|^step[-.]/i, "stepfun-official-transparent.png"],
  [/^ling|ant-ling/i, "ant-ling-mono.svg"],
  [/mimo/i, "mimo-official.png"],
  [/longcat/i, "longcat-mono.svg"],
]

function iconOf(id, name) {
  const head = String(id).split("/")[0].toLowerCase()
  if (PREFIX_ICONS[head] !== undefined) return PREFIX_ICONS[head]
  const s = id + " " + (name || "")
  for (const [re, icon] of ICON_RULES) if (re.test(s)) return icon
  return ""
}

// an icon is fetched through this service, not by the page, so the page
// loads only its own origin's files (a page's policy in magpie names its
// own folder and data: only). The name must be one the site serves, and
// the base is fixed: nothing else can be fetched here.
const ICON_NAME = /^[a-z0-9][a-z0-9._-]{0,80}\.(?:svg|png)$/i
const ICON_TTL = 60 * 60e3
const iconCache = new Map() // name → { at, type, body }

async function iconBytes(name) {
  if (!ICON_NAME.test(name)) return null
  const kept = iconCache.get(name)
  if (kept && Date.now() - kept.at < ICON_TTL) return kept
  let res
  try {
    res = await fetch(MODELDIAL_ASSETS + name, { signal: AbortSignal.timeout(8000) })
  } catch {
    return null
  }
  if (!res.ok) return null
  const body = Buffer.from(await res.arrayBuffer())
  if (!body.length || body.length > 512 * 1024) return null
  const v = { at: Date.now(), type: /\.png$/i.test(name) ? "image/png" : "image/svg+xml", body }
  if (iconCache.size >= 64) iconCache.clear()
  iconCache.set(name, v)
  return v
}

// joinDates is s in lowercase, a dashed date in one piece (2025-08-07)
const joinDates = (s) => String(s ?? "").toLowerCase().replace(/(?<!\d)(20\d\d)[-_.](\d\d)[-_.](\d\d)(?!\d)/g, "$1$2$3")

// stampsOf is the snapshot dates a name carries, each as its month and day,
// the one form every spelling has: 20261214, 261214 and 1214 are one
export function stampsOf(s) {
  const chunks = joinDates(s).match(/[\p{L}\p{N}]+/gu) || []
  return chunks.filter((c) => /^(\d{4}|\d{6}|\d{8})$/.test(c)).map((c) => c.slice(-4))
}

// tokensOf normalizes a name for matching: lowercase, split at anything
// that isn't a letter or digit and at every letter/digit boundary. With
// drop, tokens that carry no meaning for a model's identity go: a bare
// date ("1017", "20250514") and a context size ("1m"). A parameter count
// ("27b") stays: it tells one model from another.
// The dates are read apart (stampsOf): they tell a model's snapshots apart.
export function tokensOf(s, drop = true) {
  const out = []
  // letters and digits of any script, split at every letter/digit
  // boundary: a Chinese name is one token a run
  for (const chunk of joinDates(s).match(/[\p{L}\p{N}]+/gu) || []) {
    // a snapshot date (20250514, 260915) or a context size ("1m", "128k")
    // is dropped whole, before "1m" is split into a stray version "1"
    if (drop && /^(\d{4}|\d{6}|\d{8}|\d+[mk])$/.test(chunk)) continue
    for (const t of chunk.split(/(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u)) {
      if (t) out.push(t)
    }
  }
  return out
}

// multisetInter is the tokens of M found in G, a copy of M per G token
function multisetInter(G, M) {
  const seen = new Map()
  for (const t of M) seen.set(t, (seen.get(t) || 0) + 1)
  let n = 0
  for (const t of G) {
    const c = seen.get(t) || 0
    if (c > 0) {
      n++
      seen.set(t, c - 1)
    }
  }
  return n
}

// sameModel is whether two names can be one model at all: the version's
// numbers must be the same in order, and so must the words that name a
// tier or a kind. Without it claude-opus-4-6 shares three tokens of four
// with "Claude Opus 5.6" and would wear its score. What M says beyond G
// must be SOFT, words that name no other model: claude-sonnet-4-5 lacks the
// "haiku" of "Claude Haiku 4.5", and is not it.
const TIERS = new Set([
  "mini", "nano", "lite", "flash", "air", "turbo", "pro", "max", "plus", "ultra",
  "vision", "image", "video", "audio", "speech", "tts", "transcribe", "realtime", "embedding", "embeddings", "rerank", "ocr", "coder", "codex",
])
const SOFT = new Set([
  "anthropic", "claude", "openai", "google", "moonshot", "kimi", "minimax", "zhipu", "qwen", "xai", "meta", "nvidia", "baidu", "bytedance", "doubao", "mistralai", "amazon",
  "v", "preview", "free", "exp", "alpha", "beta", "latest", "dev", "contributor", "for", "coding", "expires", "on",
])
const isNum = (t) => /^\d+$/.test(t)
function sameModel(G, M) {
  const nums = (T) => T.filter(isNum).join(".")
  const tiers = (T) => T.filter((t) => TIERS.has(t)).sort().join(" ")
  return nums(G) === nums(M) && tiers(G) === tiers(M) && M.every((t) => isNum(t) || SOFT.has(t) || G.includes(t))
}

function cmpRank(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1
  return 0
}

// ---- the boards ----
//
// modeldial publishes more than one leaderboard of models, each a file of
// its own (named on its page's own Dataset record):
//
//   coding      overview.json: five axes at the weights of its policy —
//               backend, frontend, autonomous delivery ("mainline_closure",
//               which took the knowledge axis's place), aesthetics,
//               maintainability — plus elapsed time, cost, output speed
//   autonomous  overview.json's autonomousExecution: five sub-axes
//   writing     writing-leaderboard.json: eight sub-axes, keyed in Chinese
//   facts       anti-hallucination-leaderboard.json: five. "Facts held" is
//               subaxes.constraint_adherence, as the site's own page reads it
//
// The harness board ranks coding tools on one model, not models: left out.
// Each file is read on its own, kept ten minutes, and the last good copy
// answers when a read fails, so one board down takes no other with it.
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null)
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {})

const files = new Map() // url → { at, json, flight }
async function readFile(url) {
  const f = files.get(url) || { at: 0, json: null, flight: null }
  files.set(url, f)
  if (f.json && Date.now() - f.at < MODELDIAL_TTL) return f.json
  f.flight ||= (async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error(`modeldial answered ${res.status}`)
      f.json = await res.json()
      f.at = Date.now()
    } catch (e) {
      if (!f.json) throw e
      f.at = Date.now() - MODELDIAL_TTL + 60e3 // the old copy, asked again in a minute
    } finally {
      f.flight = null
    }
    return f.json
  })()
  return f.flight
}

// a key looks up its value by the model id itself, or by the id a
// vendor-prefixed key ends in (anthropic/claude-fable-5.2)
function byKey(o, id) {
  if (o[id] !== undefined) return o[id]
  for (const k of Object.keys(o)) if (k.endsWith("/" + id)) return o[k]
  return undefined
}

// ranked is a board's entries as one row per model, the best effort of
// each, in the board's order. about is overview.json, for the names, the
// dates and the "new" flags the other files don't carry.
export function ranked(entries, about) {
  const names = obj(about?.displayNames)
  const dates = obj(about?.modelReleaseDates)
  const efforts = obj(about?.effortDisplayNames)
  const news = new Set(Array.isArray(about?.newModelIds) ? about.newModelIds : [])
  const byId = new Map()
  for (const e of entries) {
    if (typeof e.id !== "string" || !e.id || num(e.score) === null) continue
    const cur = byId.get(e.id)
    const effort = String(e.effort || "")
    if (!cur) byId.set(e.id, new Map([[effort, e]]))
    else if (!cur.has(effort) || e.score > cur.get(effort).score) cur.set(effort, e)
  }
  const out = []
  for (const [id, tried] of byId) {
    // every effort the board tested, the best first: it is the model's score
    const tiers = [...tried].sort((x, y) => y[1].score - x[1].score).map(([effort, e]) => ({
      effort,
      effortName: String(obj(efforts[id])[effort] || effort), // as the site words it
      score: e.score,
      axes: e.axes,
      ms: e.ms ?? null,
      cost: e.cost ?? null,
      tps: e.tps ?? null,
    }))
    const e = tried.get(tiers[0].effort)
    const name = String(e.name || byKey(names, id) || "")
    const forms = name ? [id, name] : [id]
    out.push({
      id,
      name,
      ...tiers[0],
      others: tiers.slice(1),
      icon: iconOf(id, name),
      release: String(byKey(dates, id) || ""),
      isNew: news.has(id) || [...news].some((k) => k.endsWith("/" + id)),
      toks: forms.map((f) => tokensOf(f)),
      stamps: forms.flatMap(stampsOf),
    })
  }
  out.sort((x, y) => y.score - x.score)
  out.forEach((m, i) => (m.rank = i + 1))
  return out
}

const list = (x, what) => {
  // a file without its rows is no data: say so, not "no models"
  if (!Array.isArray(x) || !x.length) throw new Error(`modeldial's ${what} has no rows`)
  return x
}
const subScores = (o, keys) => Object.fromEntries(Object.entries(keys).map(([k, from]) => [k, num(obj(obj(o)[from]).score)]))

export const BOARDS = {
  coding: {
    url: MODELDIAL_URL,
    read(j) {
      // the publisher's own list of what its board doesn't show
      const hidden = new Set(Array.isArray(j?.hiddenModelIds) ? j.hiddenModelIds : [])
      const metrics = obj(j?.metrics)
      const entries = list(j?.snapshot?.entries, "coding board")
        .filter((e) => e && !hidden.has(e.model_id) && !hidden.has(e.candidate_id))
        .map((e) => {
          const m = obj(metrics[e.candidate_id])
          const speed = obj(obj(m.frontend).output_speed)
          return {
            id: e.model_id,
            effort: e.reasoning_effort,
            score: e.overall_score,
            axes: {
              backend: num(e.backend_score),
              frontend: num(e.frontend_score),
              delivery: num(e.mainline_closure_score),
              aesthetic: num(e.aesthetic_score),
              maintainability: num(e.maintainability_score),
            },
            ms: num(obj(m.overall).elapsed_ms),
            cost: num(obj(m.overall).estimated_api_cost_usd),
            tps: num(speed.tokens_per_second),
          }
        })
      return { entries, published: j?.snapshot?.published_at }
    },
  },
  autonomous: {
    url: MODELDIAL_URL,
    read(j) {
      const b = obj(j?.autonomousExecution)
      const entries = list(b.rows, "autonomous board").map((r) => {
        const seconds = num(r?.insights?.total_elapsed_seconds)
        return {
          id: r?.model_id,
          name: r?.display_name,
          effort: r?.reasoning_effort,
          score: r?.summary?.score,
          axes: subScores(r?.summary?.subaxes, {
            goal: "delivery", resilience: "resilience", verification: "verification", risk: "risk_handling", steps: "execution_economy",
          }),
          ms: seconds === null ? null : seconds * 1000,
          cost: num(r?.insights?.total_cost_usd),
        }
      })
      return { entries, published: b.published_at }
    },
  },
  writing: {
    url: "https://modeldial.com/data/writing-leaderboard.json",
    read(j) {
      const entries = list(j?.rows, "writing board").map((r) => ({
        id: r?.model_id,
        name: r?.display_name,
        effort: r?.reasoning_effort,
        score: r?.summary?.score,
        axes: subScores(r?.summary?.subaxes, {
          semantics: "语义与事实", evidence: "材料综合与取舍", intent: "意图与语境", rules: "指令与边界",
          prose: "中文表达", genre: "文体与场景适配", flow: "结构与推进", complete: "内容完成度",
        }),
      }))
      return { entries, published: j?.published_at }
    },
  },
  facts: {
    url: "https://modeldial.com/data/anti-hallucination-leaderboard.json",
    read(j) {
      const entries = list(j?.rows, "anti-hallucination board")
        .filter((r) => r?.status === "ranked") // an unfinished one holds no rank there
        .map((r) => ({
          id: r.model_id,
          name: r.display_name,
          score: r.score,
          axes: {
            claims: num(r.breakdown?.claimed_delivery_pass_rate),
            closeout: num(r.breakdown?.closure_score_index),
            grounds: num(r.breakdown?.diagnostic_evidence_rate),
            ...subScores(r.subaxes, { fidelity: "source_fidelity", held: "constraint_adherence" }),
          },
        }))
      return { entries, published: j?.published_at }
    },
  },
}

async function readBoard(key) {
  const b = BOARDS[key]
  const [j, about] = await Promise.all([readFile(b.url), readFile(MODELDIAL_URL).catch(() => null)])
  const { entries, published } = b.read(j)
  return { best: ranked(entries, about), published: String(published || "") }
}

// matchScore is the best modeldial match for one gateway model, or null.
// Every candidate is the id's tail after each slash (relays namespace
// ids), its last segment and the label agents' lists call it. A modeldial
// model matches when all of its tokens are in the candidate and at most
// half of the candidate's are extra (a namespace like MaaS-Pub-Zhipu
// ahead of glm-5.3), or when the token sets are near-equal (f1); either
// way sameModel must hold.
//
// A snapshot date rules first: when both sides carry one, a model of
// another date is never the answer, whatever else agrees. The id's date
// counts, else its label's (minimax-code's "DeepSeek-Flash" is labelled
// DeepSeek-Flash-1214, and the board's "deepseek-flash" is the 1017 one). A
// date that agrees also stands in for a version the name leaves out. With
// no date to go by, ties go to the newest release, then the higher score.
export function matchScore(row, best) {
  const segs = row.id.split("/")
  // a label reads "Qwen4-Max · provider › account": the name ahead of
  // the "·" is the one to match, the trail behind it names its source
  const label = String(row.name || "").split("·")[0].trim()
  const cands = [...new Set([segs.slice(1).join("/"), segs[segs.length - 1], segs.slice(2).join("/"), label, row.name].filter(Boolean))]
  const dated = stampsOf(segs.slice(1).join("/"))
  const stamps = dated.length ? dated : stampsOf(label)
  let top = null
  for (const cand of cands) {
    const G = tokensOf(cand)
    if (!G.length) continue
    for (const m of best) {
      const stamped = stamps.some((d) => m.stamps.includes(d))
      if (stamps.length && m.stamps.length && !stamped) continue
      for (const form of m.toks) {
        const M = stamped && !G.some(isNum) ? form.filter((t) => t !== "v" && !isNum(t)) : form
        if (!M.length || !sameModel(G, M)) continue
        const inter = multisetInter(G, M)
        if (!inter) continue
        const covG = inter / G.length
        const covM = inter / M.length
        const f1 = (2 * covG * covM) / (covG + covM)
        const exact = inter === G.length && inter === M.length
        if (!exact && !(covM === 1 && covG >= 0.5) && f1 < 0.75) continue
        const rank = [stamped ? 1 : 0, exact ? 1 : 0, f1, covG, m.release || "", m.score]
        if (!top || cmpRank(rank, top.rank) > 0) top = { rank, model: m }
      }
    }
  }
  return top?.model || null
}

// scoringList is what /api/scores scores: the gateway's models and then
// every provider's own, one entry an id. The gateway is best-effort —
// down, the rest still scores — so the page works on both views.
async function scoringList(directory) {
  const out = []
  const seen = new Set()
  try {
    const g = await gatewayModels(directory)
    for (const m of g.models) {
      if (!seen.has(m.id)) {
        seen.add(m.id)
        out.push(m)
      }
    }
  } catch {
    // the gateway is down: the providers' own lists stand
  }
  for (const m of allModels(directory).models) {
    if (!seen.has(m.id)) {
      seen.add(m.id)
      out.push(m)
    }
  }
  return out
}

// gatewayScores is every board's answer for the listed models: a board that
// can't be read says so in its own error, beside the ones that can. Only
// with none of them is the whole an error.
async function gatewayScores(directory) {
  const listed = await scoringList(directory)
  const boards = {}
  await Promise.all(
    Object.keys(BOARDS).map(async (key) => {
      try {
        const { best, published } = await readBoard(key)
        const scores = {}
        for (const m of listed) {
          // a routing group is no model: nothing to score
          const hit = m.group ? null : matchScore(m, best)
          if (!hit) {
            scores[m.id] = null
            continue
          }
          const { id, toks, stamps, ...shown } = hit
          scores[m.id] = { match: id, ...shown }
        }
        boards[key] = { published, total: best.length, scores }
      } catch (e) {
        boards[key] = { error: String(e?.message || e) }
      }
    })
  )
  const all = Object.values(boards)
  if (all.every((b) => b.error)) throw new Error(all[0].error)
  return { count: listed.length, boards }
}

// start brings the service up when magpie's host loads this plugin, with
// magpie's config folder and this plugin's options (its port among them;
// magpie may move it to a free port for a command that serves no pages).
export function start({ directory: configDir, options } = {}) {
  const port = portOf(options?.port) || DEFAULT_PORT
  if (server && serving === port) return
  if (server) {
    server.close()
    server = null
  }
  const directory = configDir || process.cwd()
  serviceToken = crypto.randomBytes(24).toString("base64url")
  const ui = path.join(here, "ui.html")
  // the page's own origin and its loopback name, named beside 'self': a
  // sandboxed frame on WebKit matches no scheme-less 'self' (the same
  // reason magpie's own serviceSelf names them on the way through)
  const own = `http://127.0.0.1:${port} http://localhost:${port}`
  const service = http.createServer(async (req, res) => {
    const host = String(req.headers.host || "")
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" })
      res.end("this is a plugin's service on this computer")
      return
    }
    const cors = req.headers.origin === "null" ? { "Access-Control-Allow-Origin": "null" } : {}
    const route = (req.url || "/").split("?")[0]
    if (req.method === "OPTIONS" && route.startsWith("/api/")) {
      // the page's frame is an opaque origin, so its calls with the token
      // header are asked about first: answering asks for the token, not
      // that it be right
      res.writeHead(204, {
        ...cors,
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": TOKEN_HEADER,
        "Access-Control-Max-Age": "600",
      })
      res.end()
      return
    }
    if (route === "/" || route === "/index.html") {
      // the page's document goes to a navigation alone: a fetch carries an
      // Origin (null included) and could read the token out of the page
      const dest = String(req.headers["sec-fetch-dest"] || "")
      if (req.headers.origin !== undefined || (dest && dest !== "document" && dest !== "iframe")) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" })
        res.end("this page is opened as a page, not fetched")
        return
      }
      let html
      try {
        html = fs.readFileSync(ui, "utf8")
      } catch {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" })
        res.end("ui.html is missing")
        return
      }
      html = html.replace("__MODELDIAL_TOKEN__", serviceToken)
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          `default-src 'none'; script-src 'self' ${own}; style-src 'unsafe-inline'; ` +
          `img-src 'self' data: ${own}; connect-src 'self' ${own}; ` +
          // the desktop window on macOS and Linux frames this at
          // wails://localhost, which `*` never matches (network schemes
          // only): without wails: the frame is left blank there
          "frame-ancestors * wails:",
        "Referrer-Policy": "no-referrer",
      })
      res.end(html)
      return
    }
    if (route === "/theme.js" || route === "/ui.js") {
      // the page's own scripts, served beside its document: its policy
      // allows scripts from this origin only, and no inline script
      let js
      try {
        js = fs.readFileSync(path.join(here, route.slice(1)), "utf8")
      } catch {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
        res.end("not found")
        return
      }
      res.writeHead(200, {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      res.end(js)
      return
    }
    if (route.startsWith("/icon/")) {
      // an icon the page draws: its own origin's, so the page needs no
      // network and its policy names only itself. No token: an <img> can
      // send no header, and the name is a fixed, checked file name
      let name = ""
      try {
        name = decodeURIComponent(route.slice("/icon/".length))
      } catch {
        // a bad escape: not a name
      }
      const got = await iconBytes(name)
      if (!got) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" })
        res.end("no such icon")
        return
      }
      res.writeHead(200, {
        "Content-Type": got.type,
        "Content-Length": got.body.length,
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        // an SVG opened on its own runs no script here either
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      })
      res.end(got.body)
      return
    }
    if (route.startsWith("/api/") && !sameToken(req.headers[TOKEN_HEADER])) {
      // the token lives in the page this service served, and nowhere else
      res.writeHead(401, { "Content-Type": "application/json; charset=utf-8", ...cors })
      res.end(JSON.stringify({ ok: false, error: "this page's token wasn't given" }))
      return
    }
    if (route === "/api/scores") {
      let out, status
      try {
        const s = await gatewayScores(directory)
        out = { ok: true, at: new Date().toISOString(), source: MODELDIAL_SITE, ...s }
        status = 200
      } catch (e) {
        out = { ok: false, error: String(e?.message || e) }
        status = 502
      }
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors })
      res.end(JSON.stringify(out))
      return
    }
    if (route === "/api/all") {
      let out, status
      try {
        const a = allModels(directory)
        // which of them the gateway actually serves: copying one it
        // doesn't would hand over an id nothing answers, so the page
        // greys that button. Best-effort — the gateway down, none is
        // marked, and every copy says why. What only the gateway has (a
        // model added to its provider's picks by hand, not in the fetched
        // list) stands as a row of its own
        const gwIds = new Set()
        let gw = null
        try {
          gw = await gatewayModels(directory)
          for (const m of gw.models) gwIds.add(m.id)
        } catch {
          // the gateway didn't answer: nothing is marked as served
        }
        const models = a.models.map((m) => ({ ...m, gw: gwIds.has(m.id) }))
        if (gw) {
          const seen = new Set(models.map((m) => m.id))
          for (const m of gw.models) {
            if (m.group || seen.has(m.id)) continue // routing groups are no models
            seen.add(m.id)
            models.push({ id: m.id, name: m.name, group: false, free: false, gw: true })
          }
        }
        out = { ok: true, gw: Boolean(gw), gateway: `http://127.0.0.1:${gatewayPort(directory)}`, count: models.length, models }
        status = 200
      } catch (e) {
        out = { ok: false, error: String(e?.message || e) }
        status = 502
      }
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors })
      res.end(JSON.stringify(out))
      return
    }
    if (route === "/api/pick") {
      // a write is a POST: the token says it is this page's, and a GET
      // changes nothing even if a website ever got hold of the address
      if (req.method !== "POST") {
        res.writeHead(405, { "Content-Type": "application/json; charset=utf-8", ...cors })
        res.end(JSON.stringify({ ok: false, error: "only POST switches a model" }))
        return
      }
      const pq = new URLSearchParams((req.url || "").split("?")[1] || "")
      const pid = pq.get("provider") || ""
      const mid = pq.get("model") || ""
      const on = pq.get("on") === "1"
      if (!/^[a-z0-9][a-z0-9_-]{0,40}$/i.test(pid) || !mid || mid.length > 200 || /^[+-]/.test(mid) || /[\s\x00-\x1f]/.test(mid)) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8", ...cors })
        res.end(JSON.stringify({ ok: false, error: "bad provider or model" }))
        return
      }
      const r = await serialPick(["provider", "models", pid, (on ? "+" : "-") + mid])
      if (!r.ok && /that leaves no model exposed/.test(r.error || "")) {
        r.code = "last-pick" // its only pick: the page says so in its own words
      }
      // the exit code can be no answer — a Windows launch of the desktop app
      // hands the command over and exits with a code of its own, -4058
      // among them, after the write landed. What providers.json holds is.
      if (r.code !== "last-pick") {
        const now = await pickedSoon(directory, pid, mid, on)
        if (now === on) {
          r.ok = true
          r.verified = "file"
          delete r.error
        } else {
          // the file doesn't say (preset picks, everything, a pattern), or
          // the app it handed the work to writes a moment later: the
          // gateway's own list is the answer to "is it served as asked"
          const served = await servedNow(directory, pid, mid)
          if (served === on) {
            r.ok = true
            r.verified = "gateway"
            r.served = served
            delete r.error
          }
        }
      }
      // a write can be done and leave the list as it was (picked already,
      // or hidden by routing and the like): the page tells the reader so
      if (r.ok && typeof r.served !== "boolean") r.served = await servedNow(directory, pid, mid)
      res.writeHead(r.ok ? 200 : 502, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors })
      res.end(JSON.stringify(r))
      return
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...cors })
    res.end("not found")
  })
  server = service
  serving = port
  let tries = 0
  const listen = () =>
    service.listen(port, "127.0.0.1", () => console.log(`modeldial: service on http://127.0.0.1:${port}`))
  service.on("error", (e) => {
    if (server !== service) return
    if (e.code === "EADDRINUSE" && tries++ < 40) {
      // the host before may still hold the port while its calls finish:
      // ask again for a while before giving up
      setTimeout(() => {
        if (server === service) listen()
      }, tries <= 10 ? 200 : 1500) // it usually lets go at once
      return
    }
    console.error(`modeldial: the service on 127.0.0.1:${port}: ${e.message}`)
    server = null
    serving = 0
  })
  listen()
}