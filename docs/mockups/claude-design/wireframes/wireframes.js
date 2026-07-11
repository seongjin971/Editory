/* Editory 와이어프레임 — 테마/탭/상태 + 프레임 생성기 */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function h(tag, props) {
    const e = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (v == null) continue;
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;
      else if (k === "style") e.setAttribute("style", v);
      else if (k[0] === "o" && k[1] === "n") e.addEventListener(k.slice(2).toLowerCase(), v);
      else e.setAttribute(k, v);
    }
    for (let i = 2; i < arguments.length; i++) {
      let kid = arguments[i];
      if (kid == null || kid === false) continue;
      if (Array.isArray(kid)) { kid.forEach((c) => c != null && e.append(c.nodeType ? c : document.createTextNode(c))); }
      else e.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return e;
  }

  // 본문 플레이스홀더 줄. spec: "h54 96 92 88 - 94 ..."  ('-'=문단 간격, hNN=제목)
  function lines(spec, faintFrom) {
    const f = document.createDocumentFragment();
    const toks = spec.trim().split(/\s+/);
    toks.forEach((t, i) => {
      if (t === "-") { f.append(h("div", { class: "gap" })); return; }
      const faint = faintFrom != null && i >= faintFrom;
      if (t[0] === "h") f.append(h("div", { class: "ln hd", style: `width:${t.slice(1)}%` }));
      else f.append(h("div", { class: "ln" + (faint ? " faint" : ""), style: `width:${t}%` }));
    });
    return f;
  }

  function ico(cls) { return h("div", { class: "ico" + (cls ? " " + cls : "") }); }

  // 좌측 네비게이션
  const NAV = [
    { g: "집필", items: ["쓰기", "개요", "원고", "캐릭터", "인물관계도"], active: 0 },
    { g: "AI 분석", items: ["스토리 분석"] },
    { g: "관리", items: ["작품 관리"] },
  ];
  function navEl(rail) {
    const kids = [];
    kids.push(h("button", { class: "iconbtn", title: rail ? "펼치기" : "접기", style: "align-self:" + (rail ? "center" : "flex-start") + ";margin-bottom:6px" }, ico("circ")));
    NAV.forEach((grp) => {
      kids.push(h("div", { class: "navgroup" }, grp.g));
      grp.items.forEach((label, i) => {
        const on = grp.active === i;
        kids.push(h("div", { class: "navitem" + (on ? " on" : "") }, ico(), h("span", null, label)));
      });
    });
    return h("nav", { class: "nav" + (rail ? " rail" : "") }, ...kids);
  }

  // 서식 툴바 버튼들
  function fmtButtons() {
    return [
      h("button", { class: "tbtn", title: "굵게" }, "B"),
      h("button", { class: "tbtn it", title: "기울임" }, "I"),
      h("button", { class: "tbtn un", title: "밑줄" }, "U"),
      h("div", { class: "tdiv" }),
      h("button", { class: "tbtn", title: "제목1" }, "H1"),
      h("button", { class: "tbtn", title: "제목2" }, "H2"),
      h("div", { class: "tdiv" }),
      h("button", { class: "tbtn", title: "인용" }, "“"),
      h("button", { class: "tbtn", title: "목록" }, "•"),
      h("button", { class: "tbtn", title: "번호" }, "1."),
    ];
  }

  function saveBadge(state) {
    const map = { saved: ["저장됨", ""], saving: ["저장 중…", ""], changed: ["변경됨 · 자동 저장", "changed"] };
    const m = map[state] || map.saved;
    return h("div", { class: "save " + m[1] }, h("i", { class: "dot" }), m[0]);
  }

  // 종이(에디터 본문)
  function paperEl(opts) {
    opts = opts || {};
    const body = [];
    body.push(h("div", { class: "ln hd", style: "width:46%" }));
    body.push(lines("96 92 88 70"));
    body.push(h("div", { class: "gap" }));
    // 타자기 모드: 현재 줄 중앙 + 캐럿
    if (opts.selection) {
      const sel = h("div", { class: "selwrap" },
        h("div", { class: "ln sel", style: "width:64%" }),
        h("div", { class: "bubble" }, ...fmtButtons()));
      body.push(sel);
      body.push(lines("90 84"));
    } else {
      body.push(lines("94 90 86"));
    }
    body.push(h("div", { class: "gap" }));
    const cl = h("div", { class: "caretline tw-center" }, h("div", { class: "ln", style: "width:100%" }), h("div", { class: "caret" }));
    body.push(cl);
    body.push(lines("78 92 60", 0));
    body.push(h("div", { class: "gap" }));
    body.push(lines("94 88 90 72", 1));
    return h("div", { class: "paper" + (opts.wide ? " wide" : "") }, ...body);
  }

  // 패널 본문 (인사이트/도우미/설정)
  function panelBody(kind) {
    if (kind === "insight") {
      return [
        h("div", { class: "pcard" },
          h("div", { class: "ph" }, h("b", null, "장면 긴장도"), h("span", { class: "chip" }, "3장")),
          h("div", { class: "bars" }, h("i", { style: "height:40%" }), h("i", { style: "height:62%" }), h("i", { style: "height:48%" }), h("i", { style: "height:80%" }), h("i", { style: "height:55%" }), h("i", { style: "height:72%" }))),
        h("div", { class: "pcard" },
          h("div", { class: "ph" }, h("b", null, "인물 등장 빈도")),
          h("div", { class: "row" }, ico("circ"), h("div", { class: "ln", style: "width:70%" })),
          h("div", { class: "row" }, ico("circ"), h("div", { class: "ln", style: "width:46%" })),
          h("div", { class: "row" }, ico("circ"), h("div", { class: "ln", style: "width:58%" }))),
        h("div", { class: "pcard", style: "background:var(--warning-soft);border-color:transparent" },
          h("div", { class: "ph" }, h("b", { style: "color:var(--warning)" }, "반복 표현 5건"), h("span", { class: "chip warn" }, "검토")),
          h("div", { class: "row", style: "padding-top:0" }, h("div", { class: "ln", style: "width:88%;background:color-mix(in srgb,var(--warning) 30%,transparent)" }))),
      ];
    }
    if (kind === "assist") {
      return [
        h("div", { class: "assist-btn" }, ico(), h("div", null, h("div", { class: "ln", style: "width:90px;margin-bottom:5px" }), h("div", { class: "ln faint", style: "width:140px" }))),
        h("div", { class: "assist-btn" }, ico(), h("div", null, h("div", { class: "ln", style: "width:70px;margin-bottom:5px" }), h("div", { class: "ln faint", style: "width:120px" }))),
        h("div", { class: "assist-btn" }, ico(), h("div", null, h("div", { class: "ln", style: "width:104px;margin-bottom:5px" }), h("div", { class: "ln faint", style: "width:128px" }))),
        h("div", { style: "flex:1" }),
        h("div", { class: "chip warn", style: "align-self:flex-start" }, h("i", { class: "d" }), "AI 크레딧 사용 · 잔여 1,240"),
      ];
    }
    // settings
    return [
      h("div", { class: "pcard" },
        h("div", { class: "ph" }, h("b", null, "글꼴"), null),
        h("div", { class: "seg", style: "width:100%" }, h("button", { class: "on", style: "flex:1" }, "명조"), h("button", { style: "flex:1" }, "고딕"))),
      h("div", { class: "pcard" },
        h("div", { class: "ph" }, h("b", null, "본문 폭"), h("span", { class: "chip" }, "보통")),
        h("div", { class: "progress", style: "width:100%" }, h("i", { style: "width:55%" }))),
      h("div", { class: "pcard" },
        h("div", { class: "row", style: "justify-content:space-between;padding:0" }, h("b", { style: "font-size:12.5px" }, "타자기 모드"), h("div", { class: "toggle-ui" }))),
      h("div", { class: "pcard" },
        h("div", { class: "row", style: "justify-content:space-between;padding:0" }, h("b", { style: "font-size:12.5px" }, "집중 모드 자동 진입"), h("div", { class: "toggle-ui off" }))),
    ];
  }

  function ovPanel(side, title, kind) {
    return h("div", { class: "ov" + (side === "left" ? " left" : ""), "data-panel": kind },
      h("div", { class: "ov-head" }, h("b", null, title), h("button", { class: "iconbtn" }, ico())),
      h("div", { class: "ov-body" }, ...panelBody(kind)));
  }

  /* ============================ A안: 집중 레일 ============================ */
  function screenA() {
    const top = h("div", { class: "s-top" },
      h("button", { class: "iconbtn" }, ico()),
      h("div", { class: "doc-title" }, "제3장 · 폐허의 계약 ", h("small", null, "— 장편 ‹잿빛 서약›")),
      h("div", { style: "flex:1" }),
      saveBadge("saved"),
      h("button", { class: "iconbtn", title: "몰입 모드" }, ico("circ")));

    const editor = h("div", { class: "editor" }, paperEl({ selection: true }));

    const toolrail = h("div", { class: "toolrail" },
      h("div", { class: "rb", "data-open": "settings" }, ico()),
      h("div", { class: "rb", "data-open": "insight" }, ico()),
      h("div", { class: "rb", "data-open": "assist" }, ico()),
      h("div", { style: "flex:1" }),
      h("div", { class: "rb" }, ico("circ")));

    const status = h("div", { class: "s-status" },
      saveBadge("saved"),
      h("div", { class: "grow" }),
      h("span", { class: "stat-seg" }, h("b", null, "12,480"), "자"),
      h("span", { class: "more" },
        h("span", { class: "stat-seg" }, "원고지 ", h("b", null, "62"), "매"),
        h("span", { class: "stat-seg" }, "오늘 ", h("b", null, "+1,940"), "자"),
        h("span", { class: "stat-seg" }, "목표 80,000자", h("span", { class: "progress" }, h("i", null)))));

    const scrim = h("div", { class: "scrim" });
    const body = h("div", { class: "s-body" },
      navEl(true),
      editor,
      toolrail,
      scrim,
      ovPanel("right", "스토리 인사이트", "insight"),
      ovPanel("right", "집필 도우미", "assist"),
      ovPanel("right", "설정", "settings"));

    const scr = h("div", { class: "screen", "data-opt": "A", "data-state": "closed" }, top, body, status);

    function setState(st) {
      scr.setAttribute("data-state", st);
      $$(".ov", scr).forEach((p) => p.classList.toggle("show", p.getAttribute("data-panel") === st));
      const open = ["insight", "assist", "settings"].includes(st);
      scrim.classList.toggle("show", open);
      $$(".toolrail .rb", scr).forEach((b) => b.classList.toggle("on", b.getAttribute("data-open") === st));
      const immersive = st === "immersive";
      $(".nav", scr).style.opacity = immersive ? "0" : "1";
      $(".nav", scr).style.pointerEvents = immersive ? "none" : "";
      toolrail.style.opacity = immersive ? "0" : "1";
      status.style.opacity = immersive ? "0" : "1";
    }
    $$(".toolrail .rb[data-open]", scr).forEach((b) => b.addEventListener("click", () => {
      const k = b.getAttribute("data-open");
      setState(scr.getAttribute("data-state") === k ? "closed" : k);
    }));
    scrim.addEventListener("click", () => setState("closed"));
    scr._setState = setState;
    return scr;
  }
  const A_STATES = [["closed", "기본 (레일만)"], ["insight", "인사이트 부름"], ["assist", "도우미 부름"], ["immersive", "몰입 (모두 숨김)"]];

  /* ============================ B안: 모드 전환 ============================ */
  function screenB() {
    const modeSeg = h("div", { class: "seg" },
      h("button", { class: "on", "data-mode": "immersive" }, ico("circ"), "몰입 집필"),
      h("button", { "data-mode": "tools" }, ico(), "도구"));

    const top = h("div", { class: "s-top" },
      h("button", { class: "iconbtn" }, ico()),
      h("div", { class: "doc-title" }, "제3장 · 폐허의 계약"),
      h("div", { style: "flex:1" }),
      modeSeg,
      h("div", { style: "flex:1" }),
      saveBadge("saving"));

    const toolbar = h("div", { class: "e-toolbar" }, ...fmtButtons(), h("div", { class: "grow" }), h("span", { class: "chip" }, "타자기 모드"));
    const editor = h("div", { class: "editor" }, toolbar, paperEl({}));

    const dockTabs = h("div", { class: "dock-tabs" },
      h("div", { class: "dock-tab" }, "설정"),
      h("div", { class: "dock-tab on" }, "스토리 인사이트"),
      h("div", { class: "dock-tab" }, "집필 도우미"));
    const dock = h("div", { class: "dock" },
      h("div", { class: "grip", title: "패널 너비 조절" }),
      dockTabs,
      h("div", { class: "dock-body" }, ...panelBody("insight"), h("div", { class: "chip accent", style: "align-self:flex-start" }, h("i", { class: "d" }), "본문 최소 가독폭 보호")));

    const status = h("div", { class: "s-status" },
      h("span", { class: "stat-seg" }, h("b", null, "12,480"), "자"),
      h("span", { class: "stat-seg" }, "원고지 ", h("b", null, "62"), "매"),
      h("span", { class: "stat-seg" }, "오늘 ", h("b", null, "+1,940"), "자"),
      h("div", { class: "grow" }),
      h("span", { class: "stat-seg" }, "목표 80,000자", h("span", { class: "progress" }, h("i", null))),
      h("span", { class: "mode-pill" }, "15%"));

    const body = h("div", { class: "s-body" }, navEl(false), editor, dock);
    const scr = h("div", { class: "screen", "data-opt": "B", "data-state": "tools" }, top, body, status);

    function setMode(mode) {
      scr.setAttribute("data-state", mode);
      $$(".seg button", modeSeg).forEach((b) => b.classList.toggle("on", b.getAttribute("data-mode") === mode));
      const imm = mode === "immersive";
      dock.style.display = imm ? "none" : "";
      toolbar.style.display = imm ? "none" : "";
      status.style.opacity = imm ? "0" : "1";
      const nav = $(".nav", scr);
      nav.classList.toggle("rail", imm);
      $(".paper", scr).classList.toggle("wide", imm);
      // 몰입에서는 선택 버블만 (가벼운 서식)
    }
    $$(".seg button", modeSeg).forEach((b) => b.addEventListener("click", () => setMode(b.getAttribute("data-mode"))));
    scr._setMode = setMode;
    return scr;
  }
  const B_STATES = [["tools", "도구 (도크 열림)"], ["immersive", "몰입 집필"]];

  /* ============================ C안: 커맨드 / 소환형 ============================ */
  function screenC() {
    const top = h("div", { class: "s-top", style: "background:var(--editor-shell);border-bottom-color:transparent" },
      h("button", { class: "iconbtn", title: "메뉴" }, ico("circ")),
      h("div", { style: "flex:1" }),
      h("div", { class: "doc-title", style: "color:var(--muted);font-weight:600" }, "잿빛 서약 · 제3장"),
      h("div", { style: "flex:1" }),
      h("div", { class: "save quiet", title: "저장됨" }, h("i", { class: "dot" })));

    const editor = h("div", { class: "editor", style: "padding-bottom:84px" }, paperEl({ wide: true, selection: true }));

    const cmd = h("div", { class: "cmdbar" },
      h("div", { class: "seg" }, h("button", { class: "on" }, "집중"), h("button", null, "초고"), h("button", null, "퇴고")),
      h("div", { class: "stat" }, h("span", null, h("b", null, "12,480"), "자"), h("span", null, "원고지 ", h("b", null, "62"), "매"), h("span", null, h("b", null, "+1,940"), " 오늘")),
      h("div", { class: "cmd-k", "data-toggle": "summon" }, ico("circ"), "도구 부르기", h("span", { class: "kbd" }, "⌘K")));

    const scrim = h("div", { class: "scrim" });
    const navSheet = h("div", { class: "ov left", "data-panel": "nav", style: "width:268px" },
      h("div", { class: "ov-head" }, h("b", null, "탐색"), h("button", { class: "iconbtn" }, ico())),
      h("div", { class: "ov-body", style: "padding:8px 8px" }, navEl(false)));
    const compSheet = ovPanel("right", "집필 도우미", "assist");

    const body = h("div", { class: "s-body" }, editor, cmd, scrim, navSheet, compSheet);
    const scr = h("div", { class: "screen", "data-opt": "C", "data-state": "base" }, top, body);

    function setState(st) {
      scr.setAttribute("data-state", st);
      const summon = st === "summon";
      scrim.classList.toggle("show", summon);
      navSheet.classList.toggle("show", summon);
      compSheet.classList.toggle("show", summon);
      cmd.querySelector(".cmd-k").classList.toggle("on", summon);
    }
    cmd.querySelector(".cmd-k").addEventListener("click", () => setState(scr.getAttribute("data-state") === "summon" ? "base" : "summon"));
    scrim.addEventListener("click", () => setState("base"));
    scr._setState = setState;
    return scr;
  }
  const C_STATES = [["base", "몰입 (chrome 최소)"], ["summon", "도구 소환 (⌘K)"]];

  /* ============================ 모바일 ============================ */
  function mNav(active) {
    const items = ["쓰기", "개요", "원고", "인사이트", "더보기"];
    return h("div", { class: "m-bottom" }, ...items.map((t, i) => h("div", { class: "m-tab" + (i === active ? " on" : "") }, ico(), h("span", null, t))));
  }
  function mPaper(sel) {
    const kids = [h("div", { class: "ln hd", style: "width:60%" }), lines("96 90 84"), h("div", { class: "gap" })];
    if (sel) kids.push(h("div", { class: "selwrap" }, h("div", { class: "ln sel", style: "width:80%" }), h("div", { class: "bubble", style: "left:0;top:-40px" }, ...fmtButtons().slice(0, 5))));
    kids.push(lines("92 88 70 90", 1));
    return h("div", { class: "m-paper" }, ...kids);
  }
  function phone(opt) {
    if (opt === "A") {
      const scr = h("div", { class: "phone-screen" },
        h("div", { class: "m-top" }, h("button", { class: "iconbtn" }, ico()), h("div", { class: "doc-title", style: "font-size:12px" }, "제3장"), h("div", { style: "flex:1" }), saveBadge("saved")),
        h("div", { class: "m-editor" }, mPaper(true)),
        h("div", { class: "fab" }, ico(), "도구"),
        mNav(0));
      return h("div", { class: "phone" }, scr);
    }
    if (opt === "B") {
      const scr = h("div", { class: "phone-screen" },
        h("div", { class: "m-top" }, h("div", { class: "seg", style: "transform:scale(.92);transform-origin:left" }, h("button", { class: "on" }, "몰입"), h("button", null, "도구")), h("div", { style: "flex:1" }), h("div", { class: "save quiet" }, h("i", { class: "dot" }))),
        h("div", { class: "m-editor" }, mPaper(false)),
        h("div", { class: "m-toolbar" }, ...fmtButtons()),
        mNav(0));
      return h("div", { class: "phone" }, scr);
    }
    // C: 소환 시트 열린 상태
    const scr = h("div", { class: "phone-screen" },
      h("div", { class: "m-top", style: "background:var(--editor-shell);border-bottom-color:transparent" }, h("div", { style: "flex:1" }), h("div", { class: "doc-title", style: "color:var(--muted);font-size:12px" }, "제3장"), h("div", { style: "flex:1" }), h("div", { class: "save quiet" }, h("i", { class: "dot" }))),
      h("div", { class: "m-editor" }, mPaper(false)),
      h("div", { class: "scrim show" }),
      h("div", { class: "sheet" },
        h("div", { class: "handle" }),
        h("div", { class: "seg" }, h("button", { class: "on", style: "flex:1" }, "도우미"), h("button", { style: "flex:1" }, "인사이트"), h("button", { style: "flex:1" }, "설정")),
        ...panelBody("assist").slice(0, 3),
        h("div", { class: "chip warn", style: "align-self:flex-start" }, h("i", { class: "d" }), "AI 크레딧 사용")));
    return h("div", { class: "phone" }, scr);
  }

  /* ============================ 마운트 ============================ */
  const BUILD = { A: screenA, B: screenB, C: screenC };
  const STATES = { A: A_STATES, B: B_STATES, C: C_STATES };

  function mountStage(opt) {
    const stage = $(`.stage[data-opt="${opt}"]`);
    if (!stage) return;
    const scr = BUILD[opt]();
    const ctl = h("div", { class: "stage-ctl" }, h("span", { class: "hint" }, "상태 전환 ▸"), h("div", { class: "seg state-seg" }));
    const seg = $(".state-seg", ctl);
    STATES[opt].forEach(([val, label], i) => {
      const btn = h("button", { class: i === 0 ? "on" : "" }, label);
      btn.addEventListener("click", () => {
        $$(".state-seg button", ctl).forEach((b) => b.classList.remove("on"));
        btn.classList.add("on");
        if (opt === "B") scr._setMode(val); else scr._setState(val);
      });
      seg.append(btn);
    });
    // 기본 상태 적용
    const def = STATES[opt][0][0];
    if (opt === "B") scr._setMode(def); else scr._setState(def);
    stage.append(ctl, scr);
  }
  function mountPhone(opt) {
    const host = $(`.phone-host[data-opt="${opt}"]`);
    if (host) host.append(phone(opt));
  }

  // 탭
  function initTabs() {
    const tabs = $$(".tab");
    function show(opt) {
      tabs.forEach((t) => t.classList.toggle("on", t.getAttribute("data-opt") === opt));
      $$(".opt").forEach((s) => (s.hidden = s.getAttribute("data-opt") !== opt));
      try { localStorage.setItem("editory.wf.tab", opt); } catch (e) {}
    }
    tabs.forEach((t) => t.addEventListener("click", () => show(t.getAttribute("data-opt"))));
    let init = "A";
    try { init = localStorage.getItem("editory.wf.tab") || "A"; } catch (e) {}
    show(["A", "B", "C"].includes(init) ? init : "A");
  }

  // 테마
  function initTheme() {
    const btn = $("#themeToggle");
    function apply(t) {
      document.documentElement.setAttribute("data-theme", t);
      try { localStorage.setItem("editory.wf.theme", t); } catch (e) {}
      if (btn) $(".lbl", btn).textContent = t === "dark" ? "라이트" : "다크";
    }
    let t = "light";
    try { t = localStorage.getItem("editory.wf.theme") || "light"; } catch (e) {}
    apply(t === "dark" ? "dark" : "light");
    if (btn) btn.addEventListener("click", () => apply(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark"));
  }

  document.addEventListener("DOMContentLoaded", function () {
    ["A", "B", "C"].forEach((o) => { mountStage(o); mountPhone(o); });
    initTabs();
    initTheme();
  });
})();
