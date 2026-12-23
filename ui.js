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
    noSwitch: "此模型 ID 无法开关（过长或含空白）",
    tipCopy: "复制模型 ID", tipSite: "在浏览器中打开 modeldial.com",
    colRank: "排名", colModel: "模型", colOverall: "综合",
    colBackend: "后端工程", colFrontend: "前端交互", colKnowledge: "知识推理", colAesthetic: "视觉审美", colMaintain: "可维护性",
    colElapsed: "评测用时", colCost: "费用",
    levels: (n) => n + " 个档位",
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
    noSwitch: "This model ID can't be switched (too long or has spaces)",
    tipCopy: "Copy the model ID", tipSite: "Open modeldial.com in the browser",
    colRank: "Rank", colModel: "Model", colOverall: "Overall",
    colBackend: "Backend", colFrontend: "Frontend", colKnowledge: "Knowledge", colAesthetic: "Aesthetic", colMaintain: "Maint.",
    colElapsed: "Elapsed", colCost: "Cost",
    levels: (n) => n + " levels",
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
  // a model's own page on modeldial.com, as its links spell it
  const modeldialPage = (m, e) =>
    "https://modeldial.com/models/" + encodeURIComponent(m) +
    "?config=" + encodeURIComponent(String(m) + (e ? "~" + e : "")) + "&axis=overall"

  const CHEV = "m5.5 6.5 2.5 2.5 2.5-2.5"
  const COPY_ICON = "M5.5 5.5V3.5h7v7h-2M3.5 5.5h7v7h-7z"
  const SITE_ICON = "M6.5 3.5H3.5v9h9V9.5M9 3.5h3.5V7M12.5 3.5 7.5 8.5"
  const REFRESH_ICON = "M14 8a6 6 0 1 1-6-6c1.68 0 3.29.67 4.49 1.83L14 5.33M14 2v3.33h-3.33"
  const AXES = [
    ["backend", "colBackend"],
    ["frontend", "colFrontend"],
    ["knowledge", "colKnowledge"],
    ["aesthetic", "colAesthetic"],
    ["maintainability", "colMaintain"],
  ]
  const $ = (id) => document.getElementById(id)
  document.title = L.title
  $("refresh").title = L.refresh
  $("refresh").append(svgIcon(REFRESH_ICON, 15, 1.5))
  $("site").title = L.tipSite
  $("site").append(svgIcon(SITE_ICON, 14, 1.5))

  let models = [] // the gateway's rows, routing groups left out
  let scores = null // modelId → {score, axes, effort, efforts, ms, cost, release, isNew, match, name} | null
  let rows = [] // the table's rows: one per modeldial model, or per unmatched gateway model
  let scoreState = "" // "", "loading", "done", "failed"
  let scoreNote = ""
  let sortKey = "score" // "score" | axis keys | "ms" | "cost"
  let sortDir = "desc"
  let lastErr = ""
  let gwUp = true // whether the gateway answered: its picks can be switched
  let gwAddr = "" // the gateway's address, shown in the header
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
  const api = (path, init) =>
    fetch(path, { cache: "no-store", ...init, headers: { "x-modeldial-token": TOKEN, ...(init && init.headers) } })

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
    return key === "score" ? r.s.score : key === "ms" ? r.s.ms : key === "cost" ? r.s.cost : r.s.axes?.[key]
  }
  const fmtMs = (ms) => {
    if (typeof ms !== "number" || !isFinite(ms)) return null
    const s = Math.round(ms / 1000) // 59.9s rounds to 1m 0s, not 0m 60s
    return Math.floor(s / 60) + "m " + (s % 60) + "s"
  }
  const fmtCost = (c) => (typeof c === "number" && isFinite(c) ? "$" + c.toFixed(2) : null)

  // rebuild merges the gateway's models into the table's rows: one row per
  // modeldial model, its gateway models listed under it; a model that
  // matched nothing stands alone. Ranks renumber by score, desc.
  function rebuild() {
    const byKey = new Map()
    rows = []
    for (const m of models) {
      const s = scores ? scores[m.id] : undefined
      if (scores && !s) continue // no modeldial score: it isn't listed at all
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
    line.append(nm)
    if (isFreeModel(m)) line.append(el("span", "badge-free", L.free))
    const tail = rowSource(m)
    if (tail) line.append(el("span", "stail", tail))
    if (on) line.append(copyButton(m.id))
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

  function headCell(label, key) {
    const th = el("th", "sort")
    th.append(el("span", "", label), svgIcon(CHEV, 9, 2))
    th.lastChild.classList.add("sarrow")
    th.setAttribute("aria-sort", sortKey === key ? (sortDir === "desc" ? "descending" : "ascending") : "none")
    th.title = label + " · " + L.sortHint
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
    for (const [key, label] of AXES) {
      const th = headCell(L[label], key)
      th.classList.add("ax")
      tr.append(th)
    }
    const thEl = headCell(L.colElapsed, "ms")
    thEl.classList.add("el")
    tr.append(thEl)
    const thCst = headCell(L.colCost, "cost")
    thCst.classList.add("cst")
    tr.append(thCst)
    thead.append(tr)
    const tbody = el("tbody")
    for (const r of sortedRows()) {
      const row = el("tr")
      const s = r.s
      row.append(el("td", "rk" + (s ? "" : " none"), s ? String(r.rank || "").padStart(2, "0") : "—"))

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
      if (s?.isNew) name.append(el("span", "badge-new", zh ? "新" : "New"))
      if (s?.effort) name.append(el("span", "chip", s.effort + (s.efforts > 1 ? " · " + L.levels(s.efforts) : "")))
      if (s?.release) name.append(el("span", "date", s.release))
      // a row with no score IS its gateway model: the copy sits beside it.
      // A scored row lists its gateway models below, each with its own.
      if (!s && r.subs.length && isOn(r.subs[0])) name.append(copyButton(r.subs[0].id))
      who.append(name)
      if (s && r.subs.length) {
        const subs = el("div", "subs")
        for (const m of r.subs) subs.append(subLine(m))
        who.append(subs)
      }
      mrow.append(who)
      td.append(mrow)
      row.append(td)

      const ov = el("td", "ov" + (s ? "" : " none"), s ? s.score.toFixed(2) : scoreState === "loading" && !scores ? "…" : "—")
      if (!s && scoreState === "failed") ov.title = L.scoresFailed + (scoreNote ? (zh ? "：" : ": ") + scoreNote : "")
      row.append(ov)
      for (const [key] of AXES) {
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
      const el1 = el("td", "el" + (s && s.ms != null ? "" : " none"), s ? (fmtMs(s.ms) || "—") : scoreState === "loading" && !scores ? "…" : "—")
      row.append(el1)
      const cst = el("td", "cst" + (s && s.cost != null ? "" : " none"), s ? (fmtCost(s.cost) || "—") : scoreState === "loading" && !scores ? "…" : "—")
      row.append(cst)
      if (s) {
        const via = L.matched(s.match, s.name, s.effort)
        ov.title = via
        el1.title = via + " · " + L.colElapsed
        cst.title = via + " · " + L.colCost
      }
      tbody.append(row)
    }
    table.append(thead, tbody)
    scroll.append(table)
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
    gwAddr = next.gwUp ? next.addr : ""
    $("gwline").textContent = gwAddr
    // a write this page is still making keeps the state it asked for, for
    // its own row only: the list read may be older than the write, and
    // drawing it back would flip the switch the reader just set
    for (const m of models) {
      const want = pending.get(m.id)
      if (want !== undefined) m.gw = want
    }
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
    const keep = g ? g.scrollTop : 0
    const keepX = g ? g.scrollLeft : 0
    let next = null // the read lists, applied together once everything came
    try {
      const r = await api("./api/all")
      const j = await r.json().catch(() => null)
      if (!r.ok || !j || j.error) throw new Error((j && j.error) || "HTTP " + r.status)
      next = { models: Array.isArray(j.models) ? j.models : [], gwUp: j.gw !== false, addr: j.gateway || "" }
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
      scores = j.scores || {}
      scoreState = "done"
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
      for (const [k, v] of Object.entries(m.data.tokens || {})) {
        if (typeof v === "string" && v) root.style.setProperty("--mg-" + k, v)
      }
      if (String(m.data.lang || "").toLowerCase().startsWith("zh") !== zh) location.reload()
      return
    }
    if (m.event === "visibility" && m.data && m.data.visible) load()
  })
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load()
  })

  $("refresh").onclick = load
  $("notice").onclick = () => {
    $("notice").hidden = true
  }
  $("site").onclick = () => {
    winCall("url.open", { url: "https://modeldial.com/" }).catch(() => notice(L.openFailed))
  }
  load()
