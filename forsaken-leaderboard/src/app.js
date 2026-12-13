(() => {
  "use strict";

  // ===== 설정 =====
  // Netlify에서 열면 같은 사이트의 /api/board, 다른 곳(GitHub Pages 등)에서 열면 Netlify API 주소를 사용
  const REMOTE_API = "__API_URL__";
  const API = /\.netlify\.app$/.test(location.hostname) || location.hostname === "localhost" ? "/api/board" : REMOTE_API;
  const POLL_MS = 20000;

  // 캐릭터 목록 (게임 업데이트 시 여기만 고치면 됨)
  const CHARACTERS = {
    survivor: ["Noob", "Guest 1337", "Elliot", "Shedletsky", "Two Time", "Chance", "007n7", "Dusekkar", "Builderman", "Taph", "Veeronica"],
    killer: ["c00lkidd", "Jason", "John Doe", "1x1x1x1", "Noli", "Guest 666"],
  };
  const SIDE_OF = new Map();
  for (const s in CHARACTERS) for (const c of CHARACTERS[s]) SIDE_OF.set(c.toLowerCase(), s);
  const sideOf = (c) => SIDE_OF.get(String(c).toLowerCase()) || "custom";
  const SIDE_LABEL = { survivor: "생존자", killer: "살인마", custom: "기타" };

  // ===== 상태 =====
  const state = { players: [], tab: "total", side: "all", char: null, q: "", sort: "sum", me: "" };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const fmt = (n) => Number(n).toLocaleString("ko-KR");

  // ===== 저장된 로그인 정보 =====
  const LS = "fsk_lb_me";
  function loadMe() {
    try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch { return null; }
  }
  const saved = loadMe();
  if (saved) state.me = saved.name || "";

  // ===== 통신 =====
  let loading = false;
  async function fetchBoard(manual) {
    if (loading) return;
    loading = true;
    if (manual) { const b = $("btnRefresh"); b.classList.remove("spin"); void b.offsetWidth; b.classList.add("spin"); }
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(API, { cache: "no-store", signal: ctl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      state.players = Array.isArray(d.players) ? d.players : [];
      render();
    } catch (e) {
      if (!state.players.length) showEmpty("기록을 불러오지 못했어요. 잠시 후 새로고침해 주세요.");
      if (manual) toast("불러오기 실패: 네트워크를 확인하세요");
    } finally {
      clearTimeout(t);
      loading = false;
    }
  }
  async function post(body) {
    const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let d = {};
    try { d = await r.json(); } catch {}
    if (!r.ok) throw new Error(d.error || "요청에 실패했어요 (" + r.status + ")");
    return d;
  }

  // ===== 계산 =====
  function summarize(p) {
    const entries = Object.entries(p.chars || {});
    let sum = 0, max = 0, best = "";
    for (const [c, l] of entries) { sum += l; if (l > max) { max = l; best = c; } }
    return { name: p.name, updated: p.updated, sum, max, best, count: entries.length, avg: entries.length ? sum / entries.length : 0, chars: p.chars };
  }
  function allChars() {
    const m = new Map();
    for (const c of [...CHARACTERS.survivor, ...CHARACTERS.killer]) m.set(c.toLowerCase(), { name: c, n: 0 });
    for (const p of state.players) for (const c in p.chars) {
      const k = c.toLowerCase();
      if (!m.has(k)) m.set(k, { name: c, n: 0 });
      m.get(k).n++;
    }
    return [...m.values()];
  }
  function ago(ts) {
    if (!ts) return "-";
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return "방금";
    if (s < 3600) return Math.floor(s / 60) + "분 전";
    if (s < 86400) return Math.floor(s / 3600) + "시간 전";
    return Math.floor(s / 86400) + "일 전";
  }

  // ===== 렌더 =====
  function render() {
    renderStats();
    $("charPicker").hidden = state.tab !== "char";
    $("sortTotal").hidden = state.tab !== "total";
    if (state.tab === "char") renderChips();
    const rows = state.tab === "total" ? totalRows() : charRows();
    renderRanking(rows);
  }

  function renderStats() {
    let rec = 0, top = 0, last = 0;
    for (const p of state.players) {
      for (const c in p.chars) { rec++; if (p.chars[c] > top) top = p.chars[c]; }
      if (p.updated > last) last = p.updated;
    }
    $("stPlayers").textContent = fmt(state.players.length);
    $("stRecords").textContent = fmt(rec);
    $("stTop").textContent = top ? fmt(top) : "-";
    $("stUpdated").textContent = ago(last);
  }

  function renderChips() {
    const list = allChars().filter((c) => state.side === "all" || sideOf(c.name) === state.side);
    list.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    if (!state.char || !allChars().some((c) => c.name.toLowerCase() === state.char.toLowerCase())) {
      state.char = (list.find((c) => c.n) || list[0] || {}).name || null;
    }
    $("charChips").innerHTML = list.map((c) =>
      `<button class="chip${state.char && c.name.toLowerCase() === state.char.toLowerCase() ? " on" : ""}" data-char="${esc(c.name)}"><span class="dot ${sideOf(c.name)}"></span>${esc(c.name)}<i>${c.n}</i></button>`
    ).join("") || `<span class="empty-chip">해당 캐릭터가 없어요</span>`;
  }

  function filterQ(arr) {
    const q = state.q.trim().toLowerCase();
    return q ? arr.filter((r) => r.name.toLowerCase().includes(q)) : arr;
  }

  function totalRows() {
    const key = state.sort;
    const arr = state.players.map(summarize).filter((s) => s.count);
    arr.sort((a, b) => b[key] - a[key] || b.sum - a.sum || a.name.localeCompare(b.name));
    const unit = { sum: "합계", max: "최고", avg: "평균", count: "캐릭터" }[key];
    return arr.map((s) => ({
      name: s.name,
      value: key === "avg" ? Math.round(s.avg * 10) / 10 : s[key],
      unit: key === "count" ? "개" : "Lv",
      label: unit,
      extra: `${s.count}개 캐릭터 · 최고 ${esc(s.best)} Lv.${fmt(s.max)}`,
    }));
  }

  function charRows() {
    if (!state.char) return [];
    const k = state.char.toLowerCase();
    const arr = [];
    for (const p of state.players) for (const c in p.chars) if (c.toLowerCase() === k) arr.push({ name: p.name, value: p.chars[c], updated: p.updated });
    arr.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    return arr.map((r) => ({ ...r, unit: "Lv", label: SIDE_LABEL[sideOf(state.char)], extra: `${esc(state.char)} · ${ago(r.updated)} 갱신` }));
  }

  function renderRanking(all) {
    // 순위는 검색 전에 매김 (동점 = 같은 순위)
    let prev = null, rank = 0;
    all.forEach((r, i) => { if (r.value !== prev) { rank = i + 1; prev = r.value; } r.rank = rank; });
    const rows = filterQ(all);
    const max = all.length ? all[0].value || 1 : 1;
    const meK = state.me.toLowerCase();

    // 시상대 (검색 중이 아닐 때만)
    const pod = $("podium");
    if (!state.q && all.length) {
      const slot = (r, cls, medal) => r
        ? `<div class="pod ${cls}" data-name="${esc(r.name)}"><div class="medal">${medal}</div><div class="nm">${esc(r.name)}</div><div class="val">${fmt(r.value)}<small>${r.unit}</small></div><div class="ex">${r.extra}</div></div>`
        : `<div class="pod empty"></div>`;
      pod.innerHTML = slot(all[1], "p2", "🥈") + slot(all[0], "p1", "🥇") + slot(all[2], "p3", "🥉");
    } else pod.innerHTML = "";

    const list = state.q ? rows : rows.slice(3);
    $("list").innerHTML = list.slice(0, 300).map((r) =>
      `<li class="row${r.name.toLowerCase() === meK ? " me" : ""}" data-name="${esc(r.name)}">
        <div class="rk">${r.rank}</div>
        <div class="who"><div class="nm">${esc(r.name)}</div><div class="ex">${r.extra}</div></div>
        <div class="lv">${fmt(r.value)}<small>${r.label} ${r.unit}</small></div>
        <div class="bar"><i style="width:${Math.max(2, Math.min(100, (r.value / max) * 100))}%"></i></div>
      </li>`
    ).join("");

    if (!all.length) showEmpty(state.tab === "char"
      ? `아직 ${esc(state.char || "이 캐릭터")} 기록이 없어요. 첫 번째로 등록해 보세요!`
      : "아직 등록된 기록이 없어요. ＋ 레벨 등록을 눌러 시작하세요!");
    else if (!rows.length) showEmpty("검색 결과가 없어요.");
    else $("empty").hidden = true;
  }
  function showEmpty(msg) { const e = $("empty"); e.innerHTML = msg; e.hidden = false; }

  // ===== 상세 =====
  function openDetail(name) {
    const p = state.players.find((x) => x.name === name);
    if (!p) return;
    const s = summarize(p);
    $("dName").textContent = p.name;
    $("dSum").textContent = `캐릭터 ${s.count}개 · 합계 Lv.${fmt(s.sum)} · 평균 Lv.${fmt(Math.round(s.avg * 10) / 10)} · ${ago(p.updated)} 갱신`;
    const entries = Object.entries(p.chars).sort((a, b) => b[1] - a[1]);
    $("dList").innerHTML = entries.map(([c, l]) =>
      `<li><span><i class="dot ${sideOf(c)}" style="display:inline-block"></i>${esc(c)} <em>${SIDE_LABEL[sideOf(c)]}</em></span><b>Lv.${fmt(l)}</b></li>`).join("");
    $("btnEditMine").onclick = () => { closeSheet($("detailWrap")); openForm({ name: p.name }); };
    openSheet($("detailWrap"));
  }

  // ===== 등록 폼 =====
  function buildCharSelect() {
    const og = (label, arr) => `<optgroup label="${label}">${arr.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</optgroup>`;
    $("fChar").innerHTML = og("생존자", CHARACTERS.survivor) + og("살인마", CHARACTERS.killer) + `<optgroup label="기타"><option value="__custom">직접 입력…</option></optgroup>`;
  }
  function currentChar() {
    return $("fChar").value === "__custom" ? $("fCustom").value.trim() : $("fChar").value;
  }
  function syncLevelFromRecord() {
    const name = $("fName").value.trim().toLowerCase();
    const p = state.players.find((x) => x.name.toLowerCase() === name);
    const c = currentChar().toLowerCase();
    let lv = "";
    if (p) for (const k in p.chars) if (k.toLowerCase() === c) lv = p.chars[k];
    $("fLevel").value = lv;
    $("btnDelete").hidden = lv === "";
  }
  function openForm(pref = {}) {
    const me = loadMe();
    $("fName").value = pref.name || (me && me.name) || "";
    $("fPin").value = me && me.pin && (!pref.name || pref.name === me.name) ? me.pin : "";
    $("fRemember").checked = !!me;
    if (pref.char) {
      const known = [...CHARACTERS.survivor, ...CHARACTERS.killer].find((c) => c.toLowerCase() === pref.char.toLowerCase());
      $("fChar").value = known || "__custom";
      $("fCustom").value = known ? "" : pref.char;
    } else if (state.tab === "char" && state.char) {
      openForm.call(null, { ...pref, char: state.char }); return;
    }
    $("fCustomWrap").hidden = $("fChar").value !== "__custom";
    setMsg("");
    syncLevelFromRecord();
    openSheet($("formWrap"));
    setTimeout(() => (!$("fName").value ? $("fName") : !$("fPin").value ? $("fPin") : $("fLevel")).focus(), 60);
  }
  function setMsg(t, ok) { const m = $("fMsg"); m.textContent = t; m.classList.toggle("ok", !!ok); }

  function validate() {
    const name = $("fName").value.trim(), pin = $("fPin").value.trim(), char = currentChar(), level = Number($("fLevel").value);
    if (name.length < 2) return "닉네임을 2자 이상 입력하세요.";
    if (!/^\d{4,6}$/.test(pin)) return "PIN은 숫자 4~6자리로 입력하세요.";
    if (!char) return "캐릭터를 선택하거나 입력하세요.";
    return { name, pin, char, level };
  }
  function remember(name, pin) {
    if ($("fRemember").checked) localStorage.setItem(LS, JSON.stringify({ name, pin }));
    else localStorage.removeItem(LS);
    state.me = name;
  }
  function applyPlayer(name, player) {
    const i = state.players.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
    if (player) { if (i >= 0) state.players[i] = player; else state.players.push(player); }
    else if (i >= 0) state.players.splice(i, 1);
    render();
  }

  async function onSave(e) {
    e.preventDefault();
    const v = validate();
    if (typeof v === "string") return setMsg(v);
    if (!Number.isInteger(v.level) || v.level < 1 || v.level > 9999) return setMsg("레벨은 1~9999 사이 정수로 입력하세요.");
    const btn = $("btnSave");
    btn.disabled = true; btn.textContent = "저장 중…";
    try {
      const d = await post({ action: "upsert", ...v });
      remember(v.name, v.pin);
      applyPlayer(v.name, d.player);
      setMsg("저장했어요!", true);
      toast(`${v.char} Lv.${fmt(v.level)} 저장 완료`);
      setTimeout(() => closeSheet($("formWrap")), 450);
    } catch (err) {
      setMsg(err.message);
    } finally {
      btn.disabled = false; btn.textContent = "저장";
    }
  }
  async function onDelete() {
    const v = validate();
    if (typeof v === "string") return setMsg(v);
    if (!confirm(`${v.name}의 ${v.char} 기록을 삭제할까요?`)) return;
    try {
      const d = await post({ action: "delete", name: v.name, pin: v.pin, char: v.char });
      remember(v.name, v.pin);
      applyPlayer(v.name, d.player);
      toast("삭제했어요");
      closeSheet($("formWrap"));
    } catch (err) { setMsg(err.message); }
  }

  // ===== 시트 / 토스트 =====
  let lastFocus = null;
  function openSheet(w) { lastFocus = document.activeElement; w.hidden = false; document.body.style.overflow = "hidden"; }
  function closeSheet(w) { w.hidden = true; if ($("formWrap").hidden && $("detailWrap").hidden) document.body.style.overflow = ""; lastFocus && lastFocus.focus && lastFocus.focus(); }
  let tt;
  function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => el.classList.remove("show"), 2200); }

  // ===== 이벤트 =====
  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === b));
    state.tab = b.dataset.tab;
    render();
  }));
  document.querySelectorAll(".pill").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".pill").forEach((x) => x.classList.toggle("on", x === b));
    state.side = b.dataset.side; state.char = null;
    render();
  }));
  $("charChips").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (c) { state.char = c.dataset.char; render(); } });
  let st;
  $("search").addEventListener("input", (e) => { clearTimeout(st); st = setTimeout(() => { state.q = e.target.value; render(); }, 120); });
  $("sortTotal").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  const onRowClick = (e) => { const r = e.target.closest("[data-name]"); if (r) openDetail(r.dataset.name); };
  $("list").addEventListener("click", onRowClick);
  $("podium").addEventListener("click", onRowClick);
  $("btnRefresh").addEventListener("click", () => fetchBoard(true));
  $("btnOpenForm").addEventListener("click", () => openForm());
  $("form").addEventListener("submit", onSave);
  $("btnDelete").addEventListener("click", onDelete);
  $("fChar").addEventListener("change", () => { $("fCustomWrap").hidden = $("fChar").value !== "__custom"; syncLevelFromRecord(); });
  $("fCustom").addEventListener("input", syncLevelFromRecord);
  $("fName").addEventListener("change", syncLevelFromRecord);
  $("fPin").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); });
  document.querySelectorAll(".step").forEach((b) => b.addEventListener("click", () => {
    const i = $("fLevel"); i.value = Math.min(9999, Math.max(1, (Number(i.value) || 0) + Number(b.dataset.step)));
  }));
  document.querySelectorAll(".sheet-wrap").forEach((w) => {
    w.addEventListener("click", (e) => { if (e.target === w || e.target.closest("[data-close]")) closeSheet(w); });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.querySelectorAll(".sheet-wrap:not([hidden])").forEach(closeSheet);
  });

  // 전체 화면 (모바일)
  $("btnFull").addEventListener("click", () => {
    const d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else (el.requestFullscreen || el.webkitRequestFullscreen || (() => toast("이 브라우저는 전체 화면을 지원하지 않아요"))).call(el);
  });

  // 폴링: 화면이 보일 때만
  let timer = null;
  const startPoll = () => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden && $("formWrap").hidden) fetchBoard(); }, POLL_MS); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) fetchBoard(); });

  // ===== 소스 보호 =====
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());
  document.addEventListener("keydown", (e) => {
    const k = (e.key || "").toLowerCase();
    if (k === "f12" || (e.ctrlKey && e.shiftKey && ["i", "j", "c", "k"].includes(k)) ||
        (e.metaKey && e.altKey && ["i", "j", "c", "u"].includes(k)) || ((e.ctrlKey || e.metaKey) && ["u", "s"].includes(k))) {
      e.preventDefault(); e.stopPropagation();
    }
  }, true);

  // ===== 시작 =====
  buildCharSelect();
  $("list").innerHTML = '<li class="skel"></li>'.repeat(5);
  fetchBoard();
  startPoll();
})();
