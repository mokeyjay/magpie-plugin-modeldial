const q = new URLSearchParams(location.search)
  const zh = (q.get("lang") || "en").toLowerCase().startsWith("zh")
  document.documentElement.lang = zh ? "zh" : "en"
  const L = zh ? {
    title: "Modeldial", refresh: "刷新",
    copied: "已复制", copyFailed: "复制失败",
    tipOn: "开启以在网关启用该模型", tipOff: "点击关闭，将在网关中禁用此模型", applying: "正在应用中…",
    tipOpen: "在浏览器中打开 modeldial 详情页", free: "免费",
    lastPick: (name, p) => "「" + name + "」是 " + p + " 唯一被选中的模型，禁用它后网关将不再提供 " + p + " 的模型。若要整体停用，请到 magpie 的 Providers 页把该供应商设为「只看用量」。",
    servedStill: "已写入供应商选集，但网关仍未提供该模型：可能被路由分组、订阅或裸 ID 设置限制。",
    servedLeft: "已从供应商选集移除，但网关仍提供该模型：可能由其他账号或路由分组提供。",
    openFailed: "打开浏览器失败",
    serviceDown: "连接不上插件的本机服务：稍后点刷新重试；仍不行就在 插件 → 已安装 里停用再启用本插件。",
    stale: "插件服务已重启，页面未能自动恢复：请从侧边栏重新打开本页。",
    pickAgain: "插件服务刚刚重启过，刚才的开关没有生效，请再点一次。",
    noSwitch: "此模型 ID 无法开关（过长或含空白）",
    tipCopy: "复制模型 ID", tipSite: "在浏览器中打开当前榜单",
    colRank: "排名", colModel: "模型", colOverall: "综合",
    colElapsed: "评测用时", colCost: "费用", colSpeed: "速度", speedTip: "输出速度，tokens / 秒",
    rankTip: (n, all) => "在 modeldial 全榜 " + all + " 个模型中排第 " + n,
    source: (board, day) => "数据来自 ModelDial " + board + "榜" + (day ? "，发布于 " + day : "") + "（CC BY 4.0）",
    effortTip: (e) => "分数取自 " + e + " 档位",
    tiers: (n) => n + " 个档位", tiersTip: "展开或收起其他档位的分数；排名取最高分的档位",
    find: "搜索模型或供应商", only: "仅已启用", noHit: "没有符合条件的模型",
    gwDown: "网关未运行，暂时无法开关模型",
    unlisted: (n) => "另有 " + n + " 个模型未被这个榜单收录，没有分数，未列出",
    sortHint: "点击切换升 / 降",
    scoresFailed: "分数不可用",
    matched: (m, n, e) => "modeldial：" + m + (n && n !== m ? "（" + n + "）" : "") + (e ? " · " + e : ""),
    empty: "网关当前没有任何模型：先在 Providers 页挑选模型。",
  } : {
    title: "Modeldial", refresh: "Refresh",
    copied: "Copied", copyFailed: "Copy failed",
    tipOn: "Switch on to enable this model in the gateway", tipOff: "Click to disable: the model will be turned off in the gateway", applying: "Applying…",
    tipOpen: "Open its modeldial page in the browser", free: "free",
    lastPick: (name, p) => "\u201C" + name + "\u201D is " + p + "'s only picked model: disabling it would leave " + p + " serving none. To turn the provider off wholly, set it to \u201CUsage only\u201D on magpie's Providers page.",
    servedStill: "Picked in the provider's set, but the gateway still does not serve it: a routing group, subscription or naked-ID setting may limit it.",
    servedLeft: "Removed from the provider's set, but the gateway still serves it: another account or a routing group may provide it.",
    openFailed: "Couldn't open the browser",
    serviceDown: "Can't reach the plugin's local service: refresh in a moment, or disable and enable the plugin under Plugins → Installed.",
    stale: "The plugin's service restarted and this page couldn't recover by itself: open it again from the sidebar.",
    pickAgain: "The plugin's service had just restarted, so that switch didn't take effect. Please press it again.",
    noSwitch: "This model ID can't be switched (too long or has spaces)",
    tipCopy: "Copy the model ID", tipSite: "Open this board in the browser",
    colRank: "Rank", colModel: "Model", colOverall: "Overall",
    colElapsed: "Elapsed", colCost: "Cost", colSpeed: "Speed", speedTip: "Output speed, tokens per second",
    rankTip: (n, all) => "No. " + n + " of the " + all + " models on modeldial's whole board",
    source: (board, day) => "Data: ModelDial, " + board + " board" + (day ? ", published " + day : "") + " (CC BY 4.0)",
    effortTip: (e) => "Scored at " + e + " effort",
    tiers: (n) => n + " efforts", tiersTip: "Show or hide the other efforts' scores; the best one ranks",
    find: "Model or provider", only: "Enabled only", noHit: "No model matches",
    gwDown: "The gateway is down: models can't be switched",
    unlisted: (n) => n + (n === 1 ? " more model isn't" : " more models aren't") + " on this board, and not listed",
    sortHint: "Click toggles asc / desc",
    scoresFailed: "Scores unavailable",
    matched: (m, n, e) => "modeldial: " + m + (n && n !== m ? " (" + n + ")" : "") + (e ? " · " + e : ""),
    empty: "The gateway serves no models yet: pick some on the Providers page.",
  }
  // ---- the window's own calls, as the bridge would make them ----
  // This document was navigated out of magpie's sandboxed frame into the
  // service, so _magpie/bridge.js is gone; the frame is still the window's
  // own, and these are the very messages the bridge sends (pagebridge.js).
  // magpie answers them, checked by pluginpages.js: a copy and an external
  // link happen only while this page is seen, on the reader's own click.
  let nextCall = 0
  const calls = new Map()
  function winCall(method, params) {
    const id = ++nextCall
    return new Promise((resolve, reject) => {
      calls.set(id, { resolve, reject })
      // no window behind this page (a browser tab of its own): never answered
      setTimeout(() => calls.delete(id) && reject(new Error("timeout")), 10000)
      parent.postMessage({ magpie: 1, id, method, params }, "*")
    })
  }
  addEventListener("message", (e) => {
    if (e.source !== parent) return
    const m = e.data
    if (!m || m.magpie !== 1 || m.event) return
    const w = calls.get(m.id)
    if (!w) return
    calls.delete(m.id)
    if (m.error) w.reject(Object.assign(new Error(m.error), typeof m.code === "string" ? { code: m.code } : {}))
    else w.resolve(m.result)
  })
  // a model's own page on modeldial.com, as its links spell it: the effort
  // is one of the coding board's, another board's opens the page alone
  const modeldialPage = (m, e) =>
    "https://modeldial.com/models/" + encodeURIComponent(m) +
    (board === "coding" ? "?config=" + encodeURIComponent(String(m) + (e ? "~" + e : "")) + "&axis=overall" : "")

  const CHEV = "m5.5 6.5 2.5 2.5 2.5-2.5"
  const COPY_ICON = "M5.5 5.5V3.5h7v7h-2M3.5 5.5h7v7h-7z"
  const CHEVRON_ICON = "M3.5 6 8 10.5 12.5 6"
  const SITE_ICON = "M6.5 3.5H3.5v9h9V9.5M9 3.5h3.5V7M12.5 3.5 7.5 8.5"
  const REFRESH_ICON = "M14 8a6 6 0 1 1-6-6c1.68 0 3.29.67 4.49 1.83L14 5.33M14 2v3.33h-3.33"
  // the boards, as their tabs stand: each one's own axes (the service names
  // them, server.js's BOARDS), with the heading, and what it weighs and
  // measures for the pointer resting on it. "extra" are the run's own
  // figures, where the board has them
  const T = (z, e) => (zh ? z : e)
  const BOARDS = {
    coding: {
      name: T("编程", "Coding"), page: "coding", extra: ["ms", "cost", "tps"], digits: 2,
      axes: [
        ["backend", T("后端工程", "Backend"), T("占 25%：业务逻辑、数据处理与异常边界", "25%: business logic, data handling, edge cases")],
        ["frontend", T("前端工程", "Frontend"), T("占 20%：交互是否顺畅、状态是否正确", "20%: interaction and state that hold up")],
        ["delivery", T("自主交付", "Delivery"), T("占 25%：独立完成整个任务并自行验收", "25%: finishing and checking a whole task alone")],
        ["aesthetic", T("视觉审美", "Visual"), T("占 15%：界面的排版、层次与细节", "15%: layout, hierarchy and detail")],
        ["maintainability", T("可维护性", "Maint."), T("占 15%：代码是否清晰、便于后续修改", "15%: maintainability, code that is clear to change")],
      ],
    },
    autonomous: {
      name: T("自主执行", "Autonomy"), page: "intelligence", extra: ["ms", "cost"], digits: 1,
      axes: [
        ["goal", T("目标达成", "Goal"), T("约占 29%：核心需求是否做对、做完", "~29%: the core requirement done, and right")],
        ["resilience", T("变化应对", "Recovery"), T("约占 23%：需求变更或环境出错时能否稳住", "~23%: holding up as needs or the environment change")],
        ["verification", T("验证把关", "Verify"), T("约占 17%：交付前是否自行检查", "~17%: checking its own work before handing it over")],
        ["risk", T("主动排险", "Risk"), T("约占 18%：能否主动发现并避开隐患", "~18%: finding hidden trouble unprompted")],
        ["steps", T("步数控制", "Steps"), T("约占 13%：是否少走弯路，不等于更快或更省钱", "~13%: few wasted steps; not speed or cost")],
      ],
    },
    writing: {
      name: T("文本", "Writing"), page: "writing", extra: [], digits: 1,
      axes: [
        ["semantics", T("语义辨析", "Meaning"), T("理解：区分原文事实与推断", "Understanding: what is stated against what is inferred")],
        ["evidence", T("证据整合", "Evidence"), T("理解：从多处材料得出结论", "Understanding: a conclusion out of many sources")],
        ["intent", T("意图推断", "Intent"), T("理解：结合上下文读懂言外之意", "Understanding: what is meant beyond the words")],
        ["rules", T("规则应用", "Rules"), T("理解：按给定条件与例外行事", "Understanding: following conditions and exceptions")],
        ["prose", T("文本表达", "Prose"), T("输出：语句是否自然、准确", "Output: natural, exact wording")],
        ["genre", T("文体适配", "Genre"), T("输出：语气与格式是否合乎场合", "Output: tone and form that suit the occasion")],
        ["flow", T("叙事推进", "Flow"), T("输出：结构与节奏", "Output: structure and pace")],
        ["complete", T("成稿完整", "Complete"), T("输出：要点与收尾是否齐全", "Output: every point made, and an ending")],
      ],
    },
    facts: {
      name: T("抗幻觉", "Factuality"), page: "anti-hallucination", extra: [], digits: 1,
      axes: [
        ["claims", T("交付兑现", "Claims"), T("占 20%：声称完成的交付实测通过的比例", "20%: work claimed done that really passes")],
        ["closeout", T("验证闭环", "Close-out"), T("占 10%：声称完成前是否真的检查过", "10%: checks really run before calling it done")],
        ["grounds", T("证据支撑", "Evidence"), T("占 10%：结论是否引用真实日志或结果", "10%: conclusions resting on real logs or output")],
        ["fidelity", T("忠于原文", "Fidelity"), T("占 30%：转述材料时不篡改、不添加", "30%: retelling a source without changing it")],
        ["held", T("事实核对", "Facts"), T("占 30%：关键事实是否准确、不编造", "30%: key facts right, none made up")],
      ],
    },
  }
  let board = Object.hasOwn(BOARDS, q.get("board") || "") ? q.get("board") : "coding"
  const sortKeys = () => ["score", ...BOARDS[board].axes.map((a) => a[0]), ...BOARDS[board].extra]
  const $ = (id) => document.getElementById(id)
  document.title = L.title
  $("refresh").title = L.refresh
  $("refresh").append(svgIcon(REFRESH_ICON, 15, 1.5))
  $("site").title = L.tipSite
  $("site").append(svgIcon(SITE_ICON, 14, 1.5))

  let models = [] // the gateway's rows, routing groups left out
  let boards = null // each board's answer: {published, total, scores} | {error}
  const opened = new Set((q.get("open") || "").split(",").filter(Boolean)) // the models whose other efforts are shown
  let scores = null // the board shown: modelId → {score, axes, effort, others, ms, cost, release, isNew, match, name} | null
  let rows = [] // the table's rows: one per modeldial model, or per unmatched gateway model
  let scoreState = "" // "", "loading", "done", "failed"
  let scoreNote = ""
  // the sort outlives a reopening of this page (reopen), in its address
  let sortKey = sortKeys().includes(q.get("sort")) ? q.get("sort") : "score"
  let sortDir = q.get("dir") === "asc" ? "asc" : "desc"
  let lastErr = ""
  let gwUp = true // whether the gateway answered: its picks can be switched
  let unlisted = 0 // the models left out of the table: modeldial has no score of them
  let find = q.get("find") || "" // the header's search
  let only = q.get("only") === "1" // whether only enabled models are shown
  // the models switched here while "enabled only" is on: one switched off
  // stays in its place until the filter is pressed again, so the rows
  // under the pointer don't move up
  const touched = new Set()
  let loading = false
  let reloadQueued = false // a read asked for while one was already running
  // pending is each write this page is still making, by model: its id → the
  // state asked for. A read that comes back meanwhile keeps that state for
  // its own row only, so switching several models in a row leaves none of
  // their switches flipped back by another model's request.
  const pending = new Map()
  const TOKEN = (document.querySelector('meta[name="md-token"]') || {}).content || ""
  // every call to the service carries the token the page was served with:
  // it is this document's alone, and a request without it is turned away
  //
  // The token is one run's of the service. magpie restarts the plugin host
  // whenever it likes (an option changed, the plugin switched off and on,
  // the app back from a long sleep), and a page opened before that holds a
  // token nobody knows: 401. Only a navigation is given the new one, so the
  // page opens itself again. And while the host is still coming up nothing
  // listens on the port: a read is asked again for a few seconds.
  async function api(path, init) {
    const read = !init || !init.method || init.method === "GET"
    let r
    for (let i = 0; ; i++) {
      try {
        r = await fetch(path, { cache: "no-store", ...init, headers: { "x-modeldial-token": TOKEN, ...(init && init.headers) } })
        break
      } catch {
        if (!read || i >= 4) throw new Error(L.serviceDown)
        await new Promise((ok) => setTimeout(ok, 400 * 2 ** i))
      }
    }
    if (r.status !== 401) return r
    // just reopened for this very reason and still refused: say so, no loop
    if (Date.now() - Number(q.get("renewed") || 0) < 10000) throw new Error(L.stale)
    reopen({ renewed: Date.now(), ...(read ? {} : { again: 1 }) })
    return new Promise(() => {}) // this document is on its way out
  }

  // reopen navigates to this same page with its address brought up to date:
  // the theme and language as they are now, the sort and the scroll
  let theme = null // the window's last theme event, over the address's own
  function reopen(extra) {
    const p = new URLSearchParams(location.search)
    for (const k of ["renewed", "again"]) p.delete(k)
    if (theme) {
      p.set("dark", theme.dark ? "1" : "0")
      if (theme.lang) p.set("lang", theme.lang)
      if (theme.tokens) p.set("t", JSON.stringify(theme.tokens))
    }
    p.set("board", board)
    p.set("open", [...opened].join(","))
    p.set("sort", sortKey)
    p.set("dir", sortDir)
    p.set("find", find)
    p.set("only", only ? "1" : "0")
    p.set("top", String(Math.round(document.querySelector(".gscroll")?.scrollTop || 0)))
    for (const [k, v] of Object.entries(extra || {})) p.set(k, String(v))
    location.replace(location.pathname + "?" + p)
  }

  // the frame has an opaque origin, so the page's clipboard API may be
  // refused: the window copies as its own buttons do (magpie.copy) then
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {}
    try {
      const ta = document.createElement("textarea")
      ta.value = text
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.append(ta)
      ta.select()
      const ok = document.execCommand("copy")
      ta.remove()
      if (ok) return true
    } catch {}
    try {
      await winCall("text.copy", { text })
      return true
    } catch {
      return false
    }
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined) n.textContent = text
    return n
  }
  function svgIcon(d, size, sw) {
    const box = el("span", "")
    box.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 16 16" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    return box
  }
  // a spinner for the first read, before any row is there to draw
  function spinner() {
    const box = el("div", "loading")
    box.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="2.5"/><path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>'
    return box
  }
  // a gateway model's name: the label ahead of its "·" (the trail names the
  // source: a provider and its account), or the id
  const rowLabel = (m) => String(m.name || "").split("·")[0].trim() || m.id
  const rowSource = (m) => {
    const t = String(m.name || "").split("·")
    return t.length > 1 ? t.slice(1).join("·").trim() : ""
  }
  const axisVal = (r, key) => {
    if (!r.s) return null
    return key === "score" ? r.s.score : key === "ms" ? r.s.ms : key === "cost" ? r.s.cost : key === "tps" ? r.s.tps : r.s.axes?.[key]
  }
  const fmtMs = (ms) => {
    if (typeof ms !== "number" || !isFinite(ms)) return null
    const s = Math.round(ms / 1000) // 59.9s rounds to 1m 0s, not 0m 60s
    if (s < 3600) return Math.floor(s / 60) + "m " + (s % 60) + "s"
    const m = Math.floor(s / 60) // as the site's own page counts it
    return Math.floor(m / 60) + "h " + (m % 60) + "m"
  }
  const fmtCost = (c) => (typeof c === "number" && isFinite(c) ? "$" + c.toFixed(2) : null)

  // rebuild merges the gateway's models into the table's rows: one row per
  // modeldial model, its gateway models listed under it; a model that
  // matched nothing stands alone. Ranks renumber by score, desc.
  function rebuild() {
    const byKey = new Map()
    rows = []
    unlisted = 0
    for (const m of models) {
      const s = scores ? scores[m.id] : undefined
      if (scores && !s) {
        unlisted++ // no modeldial score: it isn't listed, the table's foot counts it
        continue
      }
      const key = s ? "m:" + s.match : "g:" + m.id
      let r = byKey.get(key)
      if (!r) {
        r = { key, main: s ? s.name || s.match : rowLabel(m), subs: [], s: s || null, rank: null }
        byKey.set(key, r)
        rows.push(r)
      }
      r.subs.push(m)
    }
    const scored = rows.filter((r) => r.s).sort((a, b) => b.s.score - a.s.score)
    scored.forEach((r, i) => (r.rank = i + 1))
  }

  // the rows as the header's search and "enabled only" leave them, each with
  // the gateway models to draw under it. A search that names the row itself
  // keeps all of them; one that names a model or a provider keeps those. A
  // model whose write is still out stays, whichever way it is going
  function shownRows() {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean)
    const has = (...t) => {
      const text = t.join(" ").toLowerCase()
      return words.every((w) => text.includes(w))
    }
    const out = []
    for (const r of sortedRows()) {
      let subs = only ? r.subs.filter((m) => isOn(m) || pending.has(m.id) || touched.has(m.id)) : r.subs
      if (words.length && !has(r.main)) subs = subs.filter((m) => has(r.main, m.id, m.name))
      if (subs.length) out.push({ ...r, subs })
    }
    return out
  }

  function sortedRows() {
    const dir = sortDir === "desc" ? -1 : 1
    const out = [...rows]
    out.sort((a, b) => {
      const va = axisVal(a, sortKey), vb = axisVal(b, sortKey)
      if (va == null && vb == null) return 0
      if (va == null) return 1 // no figure, however it is sorted
      if (vb == null) return -1
      return (va - vb) * dir
    })
    return out
  }

  // the maker-less model, or an icon that failed to load: its first letter
  // in a circle, as magpie draws a nameless thing
  function letterIcon(text) {
    const c = String(text).match(/[a-z0-9]/i)
    return el("span", "mico letter", c ? c[0].toUpperCase() : "?")
  }

  // whether this gateway model is enabled in the gateway: what the data
  // says (gw from /api/all), as a switch just used leaves it
  const isOn = (m) => !!m.gw

  function copyButton(id) {
    const b = el("button", "cpbtn")
    b.type = "button"
    b.title = L.tipCopy + (zh ? "：" : ": ") + id
    b.append(svgIcon(COPY_ICON, 12, 1.5))
    b.onclick = async (ev) => {
      ev.stopPropagation()
      const ok = await copy(id)
      const tag = el("span", "flash", ok ? L.copied : L.copyFailed)
      b.after(tag)
      setTimeout(() => tag.remove(), 900)
    }
    return b
  }

  // a model its own name calls free, as magpie reads it ("free" as a word
  // of the id or name, not freedom-7b), or one the data marked free. The
  // provider trail after "·" is no model's name: a provider called "… Free"
  // marks none of its models
  const namedFree = (...names) => names.some((n) => /(^|[^a-z])free($|[^a-z])/i.test(String(n || "").split("·")[0]))
  const isFreeModel = (m) => m.free === true || namedFree(m.id, m.name)

  // whether the service can write this model's pick at all: the provider
  // and id as /api/pick takes them
  function operable(m) {
    const cut = m.id.indexOf("/")
    if (cut < 1) return false
    const pid = m.id.slice(0, cut)
    const mid = m.id.slice(cut + 1)
    return /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(pid) && !!mid && mid.length <= 200 && !/^[+-]/.test(mid) && !/[\s\x00-\x1f]/.test(mid)
  }

  // one gateway model's line under its modeldial row: its pick switch
  // (when the gateway is up), its name, its free mark, its source, and the
  // copy of its id — kept, only a picked model has one to use
  function subLine(m) {
    const line = el("div", "sub")
    const want = pending.get(m.id)
    // a write still out shows the state it was asked for, and stays shut
    const on = want !== undefined ? want : isOn(m)
    if (gwUp) {
      const sw = pickSwitch(m, line)
      if (want !== undefined) sw.disabled = true // its own write is still out
      // an id the service would refuse keeps its switch, off and explained
      if (!operable(m)) {
        sw.disabled = true
        sw.title = L.noSwitch
      }
      line.append(sw)
    }
    const nm = el("span", "sn" + (on ? "" : " off"), rowLabel(m))
    nm.title = (m.name || m.id) + " · " + m.id
    // four cells on the grid every line shares: the switch, the provider,
    // the model with its copy. The provider leads, being what tells one line
    // from the next; the row above has named the model already. A model that
    // is off keeps the copy's room, so nothing moves as it is switched
    if (!gwUp) line.append(el("span"))
    const from = el("span", "sp" + (on ? "" : " off"), rowSource(m) || m.id.split("/")[0])
    const what = el("span", "sm")
    const cp = copyButton(m.id)
    if (!on) {
      cp.disabled = true
      cp.classList.add("kept")
    }
    what.append(nm)
    if (isFreeModel(m)) what.append(el("span", "badge-free", L.free))
    what.append(cp)
    line.append(from, what)
    return line
  }

  // the pick switch of a sub model: switching it on enables the model in
  // the gateway right away (magpie's own picking command), off disables
  // it. It flips as it is pressed; either way its own line is drawn again
  // in place — no page reload, the scroll and every other row stay put —
  // and a failure is said in the notice. What the gateway serves after
  // the write is the switch's own answer; a write that leaves the list as
  // it was says so in its own words
  function pickSwitch(m, line) {
    const held = pending.get(m.id)
    const on = held !== undefined ? held : isOn(m)
    const b = el("button", "switch" + (on ? " on" : ""))
    b.type = "button"
    b.setAttribute("role", "switch")
    b.setAttribute("aria-checked", on ? "true" : "false")
    b.title = on ? L.tipOff : L.tipOn
    b.append(el("i"))
    if (held !== undefined) {
      b.disabled = true
      b.classList.add("busy")
      b.setAttribute("aria-busy", "true")
      b.title = L.applying
    }
    b.onclick = async (ev) => {
      ev.stopPropagation()
      const want = b.getAttribute("aria-checked") !== "true"
      const focused = document.activeElement === b
      b.classList.toggle("on", want)
      b.setAttribute("aria-checked", want ? "true" : "false")
      b.disabled = true
      b.classList.add("busy")
      b.setAttribute("aria-busy", "true")
      b.title = L.applying
      const pid = m.id.split("/")[0]
      const mid = m.id.slice(pid.length + 1)
      // its own row is the page's from now until the write answers: a read
      // that lands meanwhile keeps this state for this model, and no other
      pending.set(m.id, want)
      if (only) touched.add(m.id)
      try {
        const r = await api(
          `./api/pick?provider=${encodeURIComponent(pid)}&model=${encodeURIComponent(mid)}&on=${want ? 1 : 0}`,
          { method: "POST" }
        )
        const j = await r.json().catch(() => null)
        if (!r.ok || !j || !j.ok) {
          const err = new Error((j && j.error) || "HTTP " + r.status)
          err.code = j && j.code
          throw err
        }
        // what the gateway serves after the write is the switch's answer
        const final = typeof j.served === "boolean" ? j.served : want
        m.gw = final
        if (typeof j.served === "boolean" && j.served !== want) {
          notice(want ? L.servedStill : L.servedLeft)
        }
      } catch (e) {
        notice(e.code === "last-pick" ? L.lastPick(rowLabel(m), rowSource(m) || pid) : String(e && (e.message || e)))
      }
      pending.delete(m.id)
      const next = subLine(m)
      line.replaceWith(next) // redrawn in place, on the data as it is
      if (focused) {
        const again = next.querySelector(".switch")
        if (again && !again.disabled) again.focus()
      }
      // read the rest only once nothing is being written: a read in the
      // middle would redraw a neighbour's row from a list older than its
      // own write, and flip the switch the reader had just set
      if (!pending.size) load()
    }
    return b
  }

  let noticeTimer = 0
  function notice(msg) {
    const n = $("notice")
    n.textContent = msg
    n.hidden = false
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => (n.hidden = true), 8000)
  }

  function headCell(label, key, about) {
    const th = el("th", "sort")
    th.append(el("span", "", label), svgIcon(CHEV, 9, 2))
    th.lastChild.classList.add("sarrow")
    th.setAttribute("aria-sort", sortKey === key ? (sortDir === "desc" ? "descending" : "ascending") : "none")
    th.title = label + (about ? "\n" + about : "") + "\n" + L.sortHint
    th.tabIndex = 0
    th.setAttribute("role", "button")
    th.onkeydown = (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault()
        th.click()
      }
    }
    th.onclick = () => {
      if (sortKey === key) sortDir = sortDir === "desc" ? "asc" : "desc"
      else {
        sortKey = key
        sortDir = key === "name" ? "asc" : "desc"
      }
      render()
    }
    return th
  }

  function render() {
    const box = $("list")
    if (lastErr) {
      box.replaceChildren(el("p", "err", lastErr))
      return
    }
    if (!rows.length) {
      if (!models.length && scoreState === "loading") box.replaceChildren(spinner())
      else box.replaceChildren(el("p", "muted", L.empty))
      return
    }
    const shown = shownRows()
    if (!shown.length) {
      box.replaceChildren(el("p", "muted nohit", L.noHit))
      return
    }
    const card = el("div", "card")
    const scroll = el("div", "gscroll")
    const table = el("table", "led")
    const thead = el("thead")
    const tr = el("tr")
    tr.append(el("th", "rk", L.colRank))
    tr.append(el("th", "md", L.colModel))
    const thOv = headCell(L.colOverall, "score")
    thOv.classList.add("ov")
    tr.append(thOv)
    const B = BOARDS[board]
    for (const [key, label, about] of B.axes) {
      const th = headCell(label, key, about)
      th.classList.add("ax")
      tr.append(th)
    }
    const EXTRA = {
      ms: { cls: "el", label: L.colElapsed, text: (s) => fmtMs(s.ms) },
      cost: { cls: "cst", label: L.colCost, text: (s) => fmtCost(s.cost) },
      tps: { cls: "spd", label: L.colSpeed, about: L.speedTip, text: (s) => (typeof s.tps === "number" ? String(Math.round(s.tps)) : null) },
    }
    // a figure none of the reader's models has takes no column
    const extra = B.extra.filter((key) => !scores || rows.some((r) => axisVal(r, key) != null))
    for (const key of extra) {
      const th = headCell(EXTRA[key].label, key, EXTRA[key].about)
      th.classList.add(EXTRA[key].cls)
      tr.append(th)
    }
    thead.append(tr)
    // figures puts a scored thing's numbers on the row: a model's, or one effort's
    const figures = (row, r, via) => {
      const s = r.s
      const ov = el("td", "ov" + (s ? "" : " none"), s ? s.score.toFixed(B.digits) : scoreState === "loading" && !scores ? "…" : "—")
      if (!s && scoreState === "failed") ov.title = L.scoresFailed + (scoreNote ? (zh ? "：" : ": ") + scoreNote : "")
      row.append(ov)
      for (const [key] of B.axes) {
        const v = axisVal(r, key)
        const td = el("td", "ax" + (v == null ? " none" : ""))
        if (v == null) {
          td.textContent = scoreState === "loading" && !scores ? "…" : "—"
        } else {
          td.append(el("span", "", String(Math.round(v))))
          const track = el("i")
          const fill = el("b")
          fill.style.width = Math.max(0, Math.min(100, v)) + "%"
          track.append(fill)
          td.append(track)
        }
        row.append(td)
      }
      if (s) ov.title = via
      for (const key of extra) {
        const x = EXTRA[key]
        const text = s ? x.text(s) : null
        const td = el("td", x.cls + (text ? "" : " none"), text || (scoreState === "loading" && !scores ? "…" : "—"))
        if (s) td.title = via + " · " + (x.about || x.label)
        row.append(td)
      }
    }
    const bodies = []
    for (const r of shown) {
      const tbody = el("tbody") // a model: its scores, and its providers under them
      const row = el("tr")
      const tierRows = [] // its other efforts, on the same columns
      const s = r.s
      const rk = el("td", "rk" + (s ? "" : " none"), s ? String(r.rank || "").padStart(2, "0") : "—")
      if (s?.rank) rk.title = L.rankTip(s.rank, boards?.[board]?.total || s.rank)
      row.append(rk)

      const td = el("td", "md")
      const mrow = el("div", "mrow")
      if (s?.icon) {
        const img = el("img", "mico")
        img.src = "./icon/" + encodeURIComponent(s.icon)
        img.alt = ""
        img.referrerPolicy = "no-referrer"
        img.onerror = () => img.replaceWith(letterIcon(r.main))
        mrow.append(img)
      } else {
        mrow.append(letterIcon(r.main))
      }
      const who = el("div", "mwho")
      const name = el("div", "mname")
      const nm = el("span", "nm", r.main)
      nm.title = r.main
      // a matched model links to its modeldial page: a new tab is not the
      // page's to open (a sandboxed frame), so the window opens it
      // (magpie.open, checked while this page is seen, on this click)
      if (s?.match) {
        nm.classList.add("link")
        nm.title = r.main + "\n" + L.tipOpen
        nm.tabIndex = 0
        nm.setAttribute("role", "button")
        const openIt = (ev) => {
          ev.stopPropagation()
          winCall("url.open", { url: modeldialPage(s.match, s.effort || "") }).catch(() => notice(L.openFailed))
        }
        nm.onclick = openIt
        nm.onkeydown = (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault()
            openIt(ev)
          }
        }
      }
      name.append(nm)
      who.append(name)
      // always a line of its own, as tall as the axes' bars beside it
      if (s) {
        const meta = el("div", "mmeta")
        if (s.isNew) meta.append(el("span", "badge-new", zh ? "新" : "New"))
        if (s.effort) {
          const effort = el("span", "", s.effortName)
          effort.title = L.effortTip(s.effortName)
          meta.append(effort)
        }
        if (s.others?.length) {
          const more = el("button", "more", L.tiers(s.others.length + 1))
          more.type = "button"
          more.title = L.tiersTip
          more.append(svgIcon(CHEVRON_ICON, 9, 2))
          const show = (on) => {
            more.setAttribute("aria-expanded", String(on))
            for (const t of tierRows) t.hidden = !on
          }
          more.onclick = () => {
            const on = !opened.has(s.match)
            if (on) opened.add(s.match)
            else opened.delete(s.match)
            show(on)
          }
          for (const t of s.others) {
            const line = el("tr", "tier")
            line.append(el("td", "rk"), el("td", "md", t.effortName || "—"))
            figures(line, { s: t }, L.matched(s.match, s.name, t.effortName))
            tierRows.push(line)
          }
          show(opened.has(s.match))
          meta.append(more)
        }
        if (s.release) meta.append(el("span", "date", s.release))
        if (meta.childNodes.length) who.append(meta)
      }
      mrow.append(who)
      td.append(mrow)
      row.append(td)

      figures(row, r, s ? L.matched(s.match, s.name, s.effortName) : "")
      tbody.append(row, ...tierRows)
      const under = el("tr", "from")
      const cell = el("td")
      cell.colSpan = tr.children.length
      const subs = el("div", "subs")
      for (const m of r.subs) subs.append(subLine(m))
      cell.append(subs)
      under.append(cell)
      tbody.append(under)
      bodies.push(tbody)
    }
    table.append(thead, ...bodies)
    scroll.append(table)
    const foot = el("p", "foot")
    if (scores) foot.append(el("span", "", L.source(B.name, String(boards?.[board]?.published || "").slice(0, 10))))
    if (unlisted && !find && !only) foot.append(el("span", "", L.unlisted(unlisted)))
    if (foot.childNodes.length) scroll.append(foot)
    card.append(scroll)
    box.replaceChildren(card)
  }

  function finish() {
    loading = false
    $("list").setAttribute("aria-busy", "false")
    $("refresh").disabled = false
    $("refresh").classList.remove("spin")
    // a read asked for while this one ran (a switch finished) runs now that
    // the page is free, never beside it
    if (reloadQueued) {
      reloadQueued = false
      load()
    }
  }

  function apply(next) {
    models = next.models
    gwUp = next.gwUp // as the service saw the gateway
    $("gwline").textContent = gwUp ? "" : L.gwDown
    // a write this page is still making keeps the state it asked for, for
    // its own row only: the list read may be older than the write, and
    // drawing it back would flip the switch the reader just set
    for (const m of models) {
      const want = pending.get(m.id)
      if (want !== undefined) m.gw = want
    }
  }

  // pickBoard takes the shown board's scores out of the last answer
  function pickBoard() {
    const b = boards?.[board]
    scores = b?.scores || null
    scoreState = scores ? "done" : "failed"
    scoreNote = b?.error || ""
  }

  // load reads every provider's models first, draws them, and only then
  // asks for the scores: the first time the table is up while modeldial is
  // being read. Read again while it is already drawn — the reader came
  // back to the page, or pressed refresh — what is up stays until the new
  // answer, the scroll is kept, and a failure only says so in the notice
  async function load() {
    if (loading) {
      reloadQueued = true // run once, after this read
      return
    }
    loading = true
    $("list").setAttribute("aria-busy", "true")
    $("refresh").disabled = true
    $("refresh").classList.add("spin")
    const first = !models.length
    if (first) {
      scores = null
      scoreState = "loading"
      scoreNote = ""
      rebuild()
      render() // the spinner
    }
    const g = document.querySelector(".gscroll")
    const keep = g ? g.scrollTop : Number(q.get("top")) || 0 // a reopened page's own
    const keepX = g ? g.scrollLeft : 0
    let next = null // the read lists, applied together once everything came
    try {
      const r = await api("./api/all")
      const j = await r.json().catch(() => null)
      if (!r.ok || !j || j.error) throw new Error((j && j.error) || "HTTP " + r.status)
      next = { models: Array.isArray(j.models) ? j.models : [], gwUp: j.gw !== false }
      if (first) {
        // the list is drawn as it comes, its scores after it
        lastErr = ""
        apply(next)
        next = null
        rebuild()
        render()
      }
    } catch (e) {
      if (first) {
        lastErr = String(e && (e.message || e))
        models = []
        rows = []
        scoreState = ""
        $("gwline").textContent = ""
        render()
      } else {
        notice(String(e && (e.message || e))) // what is up stays; the notice says why
      }
      finish()
      return
    }
    try {
      const r = await api("./api/scores")
      const j = await r.json().catch(() => null)
      if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || "HTTP " + r.status)
      boards = j.boards || {}
      pickBoard()
    } catch (e) {
      // the scores failed: the models still draw, wearing what it had
      scoreState = "failed"
      scoreNote = String(e && (e.message || e))
    }
    if (next) apply(next)
    rebuild()
    render()
    const g2 = document.querySelector(".gscroll")
    if (g2) {
      if (keep) g2.scrollTop = keep
      if (keepX) g2.scrollLeft = keepX
    }
    finish()
  }

  // the reader came back to the page: whatever changed outside it — a
  // model enabled on the Providers page — is read again. magpie says so
  // itself, by message: a frame in a hidden view is no hidden view to
  // itself and gets no standard visibility event (measured: a hidden view
  // is display: none, and the frame inside gets no visibilitychange), so
  // the window posts {event:"visibility"} to it as the reader comes and
  // goes (pluginpages.js's seen()). The standard event is kept for where
  // it does come: this page opened in a browser tab of its own
  addEventListener("message", (e) => {
    if (e.source !== parent) return
    const m = e.data
    if (!m || m.magpie !== 1) return
    // the window's colours or language changed: the same theme live; a new
    // language loads the page again, its words being drawn at load
    if (m.event === "theme" && m.data) {
      const root = document.documentElement
      if (m.data.dark) root.dataset.dark = "1"
      else delete root.dataset.dark
      theme = m.data
      for (const [k, v] of Object.entries(m.data.tokens || {})) {
        if (typeof v === "string" && v) root.style.setProperty("--mg-" + k, v)
      }
      if (String(m.data.lang || "").toLowerCase().startsWith("zh") !== zh) reopen()
      return
    }
    if (m.event === "visibility" && m.data && m.data.visible) load()
  })
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load()
  })

  for (const [key, b] of Object.entries(BOARDS)) {
    const tab = el("button", "tab", b.name)
    tab.type = "button"
    tab.setAttribute("aria-pressed", String(key === board))
    tab.onclick = () => {
      if (board === key) return
      board = key
      sortKey = "score"
      sortDir = "desc"
      for (const t of $("boards").children) t.setAttribute("aria-pressed", String(t === tab))
      if (!boards) return // still being read: drawn when it comes
      pickBoard()
      if (scoreState === "failed") notice(L.scoresFailed + (scoreNote ? (zh ? "：" : ": ") + scoreNote : ""))
      rebuild()
      render()
    }
    $("boards").append(tab)
  }
  $("find").placeholder = L.find
  $("find").setAttribute("aria-label", L.find)
  $("find").value = find
  $("find").oninput = () => {
    find = $("find").value
    render()
  }
  $("find").onkeydown = (ev) => {
    if (ev.key !== "Escape" || !find) return
    $("find").value = find = ""
    render()
  }
  $("only").textContent = L.only
  $("only").setAttribute("aria-pressed", String(only))
  $("only").onclick = () => {
    only = !only
    touched.clear()
    $("only").setAttribute("aria-pressed", String(only))
    render()
  }
  $("refresh").onclick = load
  $("notice").onclick = () => {
    $("notice").hidden = true
  }
  $("site").onclick = () => {
    winCall("url.open", { url: "https://modeldial.com/" + (zh ? "" : "en/") + "leaderboard/" + BOARDS[board].page }).catch(() => notice(L.openFailed))
  }
  if (q.get("again")) notice(L.pickAgain)
  load()
