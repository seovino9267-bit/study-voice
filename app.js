// 말로 공부 — 카톡 문답판 (2026-11-28 행정사님 「픽토로 설명 + 카톡 형식 문답 · 카톡 문답만 · 뚝뚝 끊기지 않게」)
// 흐름: 꾸러미(pack.enc, 암호) 열기 → 단위마다 ① 칠판: 선생님이 intro를 읽으며 점토 아이콘 카드를 하나씩 띄움
//       ② 카톡방: 의뢰인이 묻고 → 답장 3개 중 하나를 누름 → 맞으면 통과 · 한 번 틀리면 선생님이 까닭+힌트 → 다시 골라 맞으면 재교습 · 두 번 틀리면 미도출
//       → 끝나면 결과를 메일 한 번으로 창고에 보냄(창고 tools/study_voice_sync.py 가 원장·노션·망각곡선으로 잇는다).
// 매끄럽게(11/28): 단위를 시작하기 전에 그 단위 녹음을 모두 풀어(복호·디코딩) 두고 다음 단위는 뒤에서 미리 받는다.
//   화면 움직임은 transform·opacity만. 말하는 중 화면을 누르면 다음 줄로 넘어간다.
// 키(Claude·Azure)·음성 인식은 쓰지 않는다 — 대본은 창고가 공부 날마다 써서 사람 목소리로 녹음해 둔다(tools/study_lesson.py).
window.__svLoaded = true;

// 화면 파일(index.html)과 이 파일의 판이 다르면(아이폰 홈 화면 앱이 옛 화면을 붙듦) 한 번 새로 받는다.
const BUILD = 30;
(function selfHeal() {
  const have = +(document.querySelector('meta[name="sv-build"]') || {}).content || 0;
  if (have !== BUILD) {
    let tried = false; try { tried = sessionStorage.getItem("sv.heal") === String(BUILD); sessionStorage.setItem("sv.heal", String(BUILD)); } catch { }
    if (!tried) {
      (async () => { try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); } catch { }
        location.replace(location.pathname + "?v=" + Date.now() + location.hash); })();
    }
  }
})();
// 새 판 확인: 열 때·다시 돌아올 때 version.json 을 저장본 없이 읽어 번호가 더 크면 새로 받는다(공부 중에는 안 건드림).
async function checkUpdate() {
  try {
    if (document.body.classList.contains("on")) return;
    const v = await (await fetch("version.json?t=" + Date.now(), { cache: "no-store" })).json();
    if (v.build > BUILD) {
      try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); } catch { }
      location.replace(location.pathname + "?v=" + v.build + "-" + Date.now());
    }
  } catch { }
}
checkUpdate();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkUpdate(); });

const $ = (id) => document.getElementById(id) || document.createElement("div");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d = "") { try { const v = localStorage.getItem("sv." + k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("sv." + k, v); } catch { } },
};
const soundOn = () => store.get("sound", "1") === "1";

// ── 상태
let pack = null, session = null, wikiIndex = null;
let running = false;
const LOG_REPO = "seovino9267-bit/study-voice-log";

// ══ 선생님 얼굴(칠판·시작 화면) — 입은 늘리지 않고 그림을 갈아 끼운다 ══════════════════
let sprites = null;
const frames = [];
async function loadSprites() {
  try { const r = await fetch("art/sprites.json", { cache: "no-cache" }); if (!r.ok) return; sprites = await r.json(); } catch { return; }
  for (const host of [$("faceBoard"), $("faceLobby"), $("faceCoach")]) {
    const fr = document.createElement("div"); fr.className = "frame";
    const add = (src, cls, box) => {
      const im = new Image(); im.src = src; im.alt = ""; im.className = cls; im.decoding = "async";
      if (box) Object.assign(im.style, { left: box.x + "%", top: box.y + "%", width: box.w + "%", height: box.h + "%" });
      fr.append(im); return im;
    };
    add(sprites.base, "base");
    const el = {};
    for (const [k, p] of Object.entries(sprites.parts || {})) el[k] = add(p.src, "part", p);
    host.prepend(fr); frames.push(el);
  }
  if (sprites.name) $("tutorName").textContent = sprites.name;
}
function setMouth(m) { for (const el of frames) for (const k of ["m1", "m2", "m3"]) el[k] && el[k].classList.toggle("on", k === "m" + m); }
function setBlink(on) { for (const el of frames) el.eyes && el.eyes.classList.toggle("on", on); }
(function blink() { setBlink(true); setTimeout(() => setBlink(false), 130); setTimeout(blink, 2800 + Math.random() * 3400); })();
function avatarStyle(el) {     // 카톡방 선생님 프로필 사진 = 같은 그림의 얼굴 부분
  if (!sprites) { el.textContent = "👩‍🏫"; return; }
  Object.assign(el.style, { backgroundImage: `url("${sprites.base}")`, backgroundSize: "72px 108px", backgroundPosition: "-18px -22px" });
}

// ══ 점토 아이콘(art/img/icons.webp 한 장 + icons.json 자리표) ═══════════════════════════
let icons = null;
const iconImg = new Image();
async function loadIcons() {
  try { icons = await (await fetch("art/img/icons.json", { cache: "no-cache" })).json(); iconImg.src = "art/img/icons.webp"; } catch { icons = null; }
}
function iconEl(name, px) {
  const d = document.createElement("div"); d.className = "ic";
  const pos = icons && (icons.icons[name] || icons.icons["전구"]);
  if (pos) {
    // 퍼센트로 잡아 칸 크기가 바뀌어도(지난 카드는 작게) 아이콘이 따라 줄어든다
    Object.assign(d.style, { backgroundImage: "url(art/img/icons.webp)", backgroundSize: `${icons.w / icons.cell * 100}% ${icons.h / icons.cell * 100}%`,
      backgroundPosition: `${pos[0] / (icons.w - icons.cell) * 100}% ${pos[1] / (icons.h - icons.cell) * 100}%` });
  }
  return d;
}

// ══ 소리 — Web Audio 한 판. 녹음은 단위마다 미리 풀어 둔다 ═══════════════════════════════
let actx = null, analyser = null, keepAlive = null;
function audioCtx() {
  if (!actx) {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = actx.createAnalyser(); analyser.fftSize = 512; analyser.connect(actx.destination);
  }
  return actx;
}
// 아이폰: 무음 스위치가 켜져 있어도 소리가 나게 — 손가락 누름 안에서 부른다(audioSession · 조용한 <audio> 하나를 돌려 둠)
function silentWavUrl() {
  const n = 4410, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { }
  try {
    const ctx = audioCtx(); ctx.resume();
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
  } catch { }
  try { if (!keepAlive) { keepAlive = new Audio(silentWavUrl()); keepAlive.loop = true; keepAlive.volume = 0.01; } keepAlive.play().catch(() => { }); } catch { }
}

const keyStrBytes = () => b64url(store.get("packKey"));
let audioKey = null;
const rawCache = new Map();      // id → 복호한 mp3 바이트(작음 · 전부 둬도 됨)
const decCache = new Map();      // id → 풀어 둔 소리(큼 · 지금 단위와 다음 단위만)
async function rawAudio(id) {
  if (rawCache.has(id)) return rawCache.get(id);
  const p = (async () => {
    if (!audioKey) audioKey = await crypto.subtle.importKey("raw", keyStrBytes(), "AES-GCM", false, ["decrypt"]);
    const r = await fetch(`audio/${id}.bin`);
    if (!r.ok) throw new Error("녹음 없음");
    const buf = new Uint8Array(await r.arrayBuffer());
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, audioKey, buf.slice(12));
  })().catch(() => null);
  rawCache.set(id, p);
  return p;
}
function decoded(id) {
  if (!id) return Promise.resolve(null);
  if (decCache.has(id)) return decCache.get(id);
  const p = rawAudio(id).then((mp3) => mp3 ? new Promise((res) => {
    try { audioCtx().decodeAudioData(mp3.slice(0), res, () => res(null)); } catch { res(null); }
  }) : null);
  decCache.set(id, p);
  return p;
}
function lessonIds(L) { return Object.values(L._audio || {}); }
async function prepareLesson(L, keepIds) {       // 이 단위 소리를 다 풀어 두고, 지난 단위 소리는 놓아준다(휴대폰 메모리)
  const want = new Set([...lessonIds(L), ...keepIds]);
  for (const k of [...decCache.keys()]) if (!want.has(k)) decCache.delete(k);
  await Promise.all([...want].map(decoded));
}
function prefetchRaw(lessons) { (async () => { for (const L of lessons) for (const id of lessonIds(L)) { if (!running) return; await rawAudio(id); } })(); }

let curSrc = null, skipNow = null;
function playBuffer(buf, role) {
  return new Promise((resolve) => {
    const ctx = audioCtx();
    const src = ctx.createBufferSource(); src.buffer = buf;
    src.connect(role === "teacher" ? analyser : ctx.destination);     // 입은 선생님 말에만
    let raf = 0, last = -1, hold = 0;
    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let s = 0; for (const v of data) s += (v - 128) * (v - 128);
      const rms = Math.sqrt(s / data.length);
      let m = rms < 4 ? 0 : rms < 13 ? 1 : 2; if (m === 1 && Math.random() < 0.12) m = 3;
      if (m !== last && hold <= 0) { last = m; hold = 4; setMouth(m); } else hold--;
      raf = requestAnimationFrame(tick);
    };
    let guard = 0;
    const end = () => { clearTimeout(guard); cancelAnimationFrame(raf); setMouth(0); document.body.classList.remove("talking", "playing"); curSrc = null; skipNow = null; resolve(); };
    src.onended = end;
    guard = setTimeout(() => { if (curSrc === src) { try { src.onended = null; src.stop(); } catch { } end(); } }, (buf.duration + 1.5) * 1000);   // 아이폰이 끝 알림을 안 줄 때도 멈추지 않게
    if (role === "teacher") { document.body.classList.add("talking"); raf = requestAnimationFrame(tick); }
    document.body.classList.add("playing");
    curSrc = src; skipNow = () => { try { src.onended = null; src.stop(); } catch { } end(); };
    src.start();
  });
}
// 소리가 없을 때(소리 끔·녹음 없음): 글 읽을 만큼 기다린다 — 누르면 바로 넘어감
function readWait(text) {
  const ms = Math.min(7000, Math.max(1100, text.length * 48));
  return new Promise((resolve) => {
    document.body.classList.add("playing");
    const t = setTimeout(done, ms);
    function done() { clearTimeout(t); document.body.classList.remove("playing"); skipNow = null; resolve(); }
    skipNow = done;
  });
}
function stopSound() { if (skipNow) skipNow(); }
function ding() {       // 카톡 알림 비슷한 짧은 두 음(합성 — 파일 안 받음)
  if (!soundOn() || !actx) return;
  const t = actx.currentTime;
  for (const [f, d] of [[1318.5, 0], [1760, 0.09]]) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.06, t + d + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.16);
    o.start(t + d); o.stop(t + d + 0.18);
  }
}

// ══ 카톡방 ════════════════════════════════════════════════════════════════════════
const chat = $("chat");
function scrollDown() { requestAnimationFrame(() => { chat.scrollTop = chat.scrollHeight; }); }
function bubbleRow(role, text) {
  const row = document.createElement("div"); row.className = "msg " + (role === "me" ? "me" : role === "teacher" ? "t" : "c");
  const col = document.createElement("div"); col.className = "col";
  if (role !== "me") {
    const av = document.createElement("div"); av.className = "av" + (role === "teacher" ? " t" : "");
    if (role === "teacher") avatarStyle(av); else av.textContent = "🙂";
    const nm = document.createElement("div"); nm.className = "nm"; nm.textContent = role === "teacher" ? (sprites && sprites.name) || "공부 선생님" : "의뢰인";
    row.append(av); col.append(nm);
  }
  const b = document.createElement("div"); b.className = "bub"; b.textContent = text;
  col.append(b); row.append(col);
  return row;
}
async function typingThen(role, text) {       // 「…」 잠깐 → 말풍선(소리는 이미 풀려 있어 바로 나온다)
  const ty = bubbleRow(role, ""); ty.classList.add("typing");
  ty.querySelector(".bub").innerHTML = "<i></i><i></i><i></i>";
  chat.append(ty); scrollDown();
  await sleep(role === "client" ? 520 : 300);
  const row = bubbleRow(role, text);
  ty.replaceWith(row); scrollDown();
  return row;
}
// 한 줄 말하기: 말풍선을 띄우고, 녹음이 있으면 틀고(없거나 소리 끔이면 읽을 시간만큼) 끝나면 돌아온다
const inChat = () => document.body.classList.contains("mode-chat");
function teacherShow(text) {
  if (inChat()) {
    const c = $("coach"), ct = $("coachText");
    if (c.classList.contains("show")) { ct.textContent = (ct.textContent + "\n" + text).split("\n").slice(-3).join("\n"); ct.scrollTop = 1e6; }   // 반응 + 힌트를 함께 남긴다
    else { ct.textContent = text; c.classList.remove("show"); void c.offsetWidth; c.classList.add("show"); }
  } else {
    const p = $("capText"); p.textContent = text; p.classList.remove("swap"); void p.offsetWidth; p.classList.add("swap");
  }
}
async function say(role, text, audId, ctl) {
  if (!running || !text || (ctl && ctl.cut)) return;
  if (role === "client") { ding(); $("coach").classList.remove("show"); await typingThen(role, text); }
  else { teacherShow(text); await sleep(120); }
  if (!running || (ctl && ctl.cut)) return;
  const buf = soundOn() && audId ? await decoded(audId) : null;
  if (!running || (ctl && ctl.cut)) return;
  if (buf && actx && actx.state === "running") await playBuffer(buf, role); else await readWait(text);   // 소리 판이 잠겨 있으면(누름 없이 시작 등) 글로만 — 멈추지 않게
  await sleep(140);
}
function divider(text) { const d = document.createElement("div"); d.className = "divider"; d.innerHTML = "<span></span>"; d.firstChild.textContent = text; chat.append(d); scrollDown(); }
function myBubble(text, mark, cls) {
  const row = bubbleRow("me", text);
  if (mark) addMark(row, mark, cls);
  chat.append(row); scrollDown(); return row;
}
function addMark(row, mark, cls) { const m = document.createElement("span"); m.className = "mark " + cls; m.textContent = mark; row.querySelector(".col").append(m); scrollDown(); }
chat.addEventListener("click", () => stopSound());       // 말하는 중 누르면 다음 줄로
$("lecture").addEventListener("click", () => { if (!document.body.classList.contains("mode-video")) stopSound(); });   // 쇼츠 보는 중엔 화면 눌러도 안 넘어감(「건너뛰기」만)

// 아래 판 — 답장 고르기(가·나·다) · 결과 띠(정답 초록 · 힌트 뒤 노랑 · 정답 보기 빨강 + 「계속」)
let panelResolve = null;
const panel = $("panel");
function openPanel(cls, build) {
  panel.className = "panel " + cls; panel.innerHTML = '<div class="grab"></div>';
  build(panel);
  panel.scrollTop = 0;
  requestAnimationFrame(() => { panel.classList.add("show"); document.body.classList.add("sheet-up"); chat.style.paddingBottom = panel.offsetHeight + 20 + "px"; scrollDown(); });
  return new Promise((r) => (panelResolve = r));
}
function closePanel(v = null) {
  panel.classList.remove("show"); document.body.classList.remove("sheet-up"); chat.style.paddingBottom = "";
  if (panelResolve) { const r = panelResolve; panelResolve = null; r(v); }
}
function choose(list, title) {
  return openPanel("pick", (p) => {
    const h = document.createElement("h4"); h.textContent = title; p.append(h);
    const box = document.createElement("div"); box.className = "choices";
    list.forEach((c, i) => {
      const b = document.createElement("button"); b.className = "choice";
      const k = document.createElement("span"); k.className = "k"; k.textContent = "가나다"[i];
      const t = document.createElement("span"); t.textContent = c.text;
      b.append(k, t);
      b.addEventListener("click", () => { if (!panelResolve) return; b.classList.add("go"); setTimeout(() => closePanel(c), 170); });
      box.append(b);
    });
    p.append(box);
  });
}
const FB = { ok: ["✓", "정답이에요"], re: ["✓", "힌트 듣고 맞혔어요"], no: ["!", "이렇게 답하면 돼요"] };
let fbCard = null;
function feedback(kind, body, extra) {
  return openPanel("fb " + kind, (p) => {
    const h = document.createElement("div"); h.className = "fb-head";
    const ic = document.createElement("span"); ic.className = "ico"; ic.textContent = FB[kind][0];
    h.append(ic, document.createTextNode(FB[kind][1]));
    const bd = document.createElement("p"); bd.className = "fb-body";
    if (body && body.html) bd.innerHTML = body.html; else bd.textContent = body || "";
    const b = document.createElement("button"); b.className = "cta"; b.textContent = "계속";
    b.addEventListener("click", () => closePanel(true));
    p.append(h);
    if (fbCard) { const c = document.createElement("div"); c.className = "fb-card"; c.append(iconEl(fbCard.icon, 40));
      const tx = document.createElement("div"); const hb = document.createElement("b"); hb.textContent = fbCard.head; const sp = document.createElement("span"); sp.textContent = fbCard.text;
      tx.append(hb, sp); c.append(tx); p.append(c); fbCard = null; }
    if (body) p.append(bd); p.append(b);
    if (extra) { const x = document.createElement("button"); x.className = "cta2"; x.textContent = extra; x.addEventListener("click", () => closePanel("self")); p.append(x); }
  });
}
// 결과 띠를 띄운 채 선생님 말을 이어 가다가 「계속」을 누르면 그 자리에서 끊고 넘어간다
async function talkThenContinue(kind, body, lines, extra) {
  const ctl = { cut: false };
  const chain = (async () => { for (const [role, text, aud] of lines) { if (ctl.cut || !running) return; await say(role, text, aud, ctl); } })();
  const v = await feedback(kind, body, extra);
  ctl.cut = true; stopSound(); await chain;
  return v;
}

// 답장 입력칸(카톡 아래 칸) — 답을 기다릴 때만 열린다(11/28 행정사님 「답은 내가 입력하는 방식으로」)
let typeResolve = null;
const ans = $("ans");
function setComposer(on) {
  document.body.classList.toggle("await", on);
  ans.disabled = !on; $("btnSendAns").disabled = !on;
  ans.placeholder = on ? "답장을 입력하세요" : "말이 끝나면 입력할 수 있어요";
}
function waitTyped() { setComposer(true); return new Promise((r) => (typeResolve = r)); }
function submitTyped() {
  const t = ans.value.trim();
  if (!t || !typeResolve) return;
  ans.value = ""; autoGrow(); setComposer(false);
  const r = typeResolve; typeResolve = null; r(t);
}
function autoGrow() { ans.style.height = "auto"; ans.style.height = Math.min(ans.scrollHeight, 120) + "px"; }
$("composer").addEventListener("submit", (e) => { e.preventDefault(); submitTyped(); });
ans.addEventListener("input", autoGrow);
ans.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitTyped(); } });
// 아이폰 자판이 올라오면 화면 높이를 자판 위까지로 맞춘다(입력칸이 자판에 가리지 않게)
if (window.visualViewport) {
  const fit = () => { const v = visualViewport; const app = document.querySelector(".app"); app.style.height = v.height + "px"; app.style.transform = `translateY(${v.offsetTop}px)`; scrollDown(); };
  visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit);
}

// 낱말 채점: 띄어쓰기·문장부호를 지우고 «칸마다 하나라도 들어 있나» + 함정 낱말
const norm = (t) => (t || "").toLowerCase().replace(/[\s.,!?~·…'"「」『』()\-]/g, "");
function grade(said, q) {
  const s = norm(said);
  // 위키 문항(_min)은 한 칸에서 낱말 2개 이상 맞아야(셋째 줄 낱말 하나만 우연히 써도 통과되던 것 막음)
  const need = (g) => (q._min ? Math.min(q._min, g.length) : 1);
  const miss = (q.expect || []).filter((g) => g.filter((w) => s.includes(norm(w))).length < need(g));
  const hits = (q.expect || []).flatMap((g) => g.filter((w) => s.includes(norm(w))).slice(0, q._min ? 3 : 1));
  const trapWord = (q.trap || []).flat().find((w) => s.includes(norm(w))) || "";
  return { all: miss.length === 0, miss, hits, trap: !!trapWord, trapWord, missIdx: (q.expect || []).map((g, i) => (miss.includes(g) ? i : -1)).filter((i) => i >= 0) };
}
// 내 말풍선에서 맞힌 낱말에 밑줄(선생님이 내 답을 읽었다는 표시)
function highlight(row, words) {
  const b = row.querySelector(".bub"); const text = b.textContent;
  const ws = [...new Set(words.map((w) => ownWord(text, w)))].filter((w) => w && text.includes(w)).sort((x, y) => y.length - x.length);
  if (!ws.length) return;
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const rx = new RegExp(ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  b.innerHTML = esc(text).replace(new RegExp(rx.source, "g"), (m) => `<mark>${esc(m)}</mark>`);
}

// ══ 칠판 ══════════════════════════════════════════════════════════════════════════
function boardCard(c, big, stamp) {
  const d = document.createElement("div"); d.className = "bcard" + (big ? " big" : "");
  d.append(iconEl(c.icon, big ? (innerHeight < 700 ? 54 : 72) : (innerHeight < 700 ? 38 : 46)));
  const tx = document.createElement("div"); tx.className = "tx";
  const b = document.createElement("b"); b.textContent = c.head; const s = document.createElement("span"); s.textContent = c.text;
  tx.append(b, s); d.append(tx);
  if (stamp) { const st = document.createElement("div"); st.className = "stamp " + stamp[1]; st.textContent = stamp[0]; d.append(st); }
  return d;
}
function boardClear() { $("cards").innerHTML = ""; }
function boardAdd(c) {
  const box = $("cards");
  box.querySelectorAll(".bcard").forEach((e) => e.classList.add("dim"));
  if (box.children.length >= 3) box.firstElementChild.remove();
  box.append(boardCard(c));
  while (box.children.length > 1 && box.scrollHeight > box.clientHeight + 2) box.firstElementChild.remove();   // 칠판 밖으로 넘치면 오래된 카드부터 뺀다
}
function boardAnswer(c, result) {
  const box = $("cards"); box.innerHTML = "";
  box.append(boardCard(c, true, result === "통과" ? ["통과", "ok"] : result === "재교습" ? ["힌트 뒤", "re"] : ["다시 볼 것", "no"]));
}
function setProgress(done, total) { $("prog").style.transform = `scaleX(${total ? done / total : 0})`; }

// ══ 공부 한 판 ════════════════════════════════════════════════════════════════════
const FX_TEXT = { start: "좋아요, 시작할게요.", ok1: "맞아요!", ok2: "정확해요.", ok3: "좋아요, 그거예요.", okhint: "좋아요, 힌트 듣고 닿으셨어요.",
  reveal: "괜찮아요. 정답 알려 드릴게요.", nextunit: "다음 주제예요.", end: "오늘 여기까지 할게요. 수고 많으셨어요.",
  pick: "어떻게 답장하시겠어요? 하나 골라 보세요.", retry: "남은 두 개 중에 다시 골라 보세요.", wikiq: "이 쪽에서 의뢰인한테 꼭 짚어 줄 말, 어느 걸까요?" };
const fxId = (n) => (pack && pack.fx && pack.fx[n]) || null;
const fx = (n) => say("teacher", FX_TEXT[n], fxId(n));
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const quote = (ws) => ws.map((w) => `「${w}」`).join(", ");
const escH = (t) => (t || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
// 채점 낱말은 줄기(「끝나」 「안 멈」)라 그대로 보이면 어색하다 — 행정사님이 쓴 글에서 그 낱말이 든 어절을 찾아 그대로 돌려준다
function ownWord(text, w) {
  const i = text.indexOf(w); if (i < 0) return w;
  let a = i, b = i + w.length;
  while (a > 0 && !/[\s,.!?]/.test(text[a - 1])) a--;
  while (b < text.length && !/[\s,.!?]/.test(text[b])) b++;
  return text.slice(a, b);
}
// 모범 답장에 짚은 곳(초록)·빠진 곳(빨강)을 칠한다
function paintAnswer(q, g) {
  const tag = [];
  for (const grp of q.expect || []) {
    const missed = g.miss.includes(grp);
    for (const w of grp) { const i = q.answer.indexOf(w); if (i >= 0) { tag.push([i, i + w.length, missed]); break; } }
  }
  tag.sort((x, y) => x[0] - y[0]);
  let out = "", at = 0;
  for (const [a, b, missed] of tag) { if (a < at) continue; out += escH(q.answer.slice(at, a)) + `<mark class="${missed ? "miss" : "hit"}">${escH(q.answer.slice(a, b))}</mark>`; at = b; }
  return out + escH(q.answer.slice(at));
}
async function askQuestion(L, q, qi) {
  const A = L._audio || {}, key = (s) => A[`${L.id}|q${qi}${s}`];
  for (let j = 0; j < q.client.length && running; j++) await say("client", q.client[j].replace(/^의뢰인\s*[:：]\s*/, ""), key("c" + j) || (q._clientAud || [])[j]);
  let tries = 0, note = "";
  const said = [];            // 행정사님이 쓴 답 그대로(12/5 행정사님 「내가 푼 문항 너가 받아서 다시 채점해서 뭐가 부족한지 검토해서 다음 문제에 반영」)
  const got = new Set();      // 이번 문항에서 지금까지 짚은 칸(처음 답에서 짚은 칸은 힌트 뒤 답에도 쳐 준다)
  while (running) {
    const t = await waitTyped();
    if (!t || !running) return null;
    said.push(t.replace(/\s+/g, " ").trim().slice(0, 160));
    const g = grade(t, q);
    (q.expect || []).forEach((grp, i) => { if (!g.miss.includes(grp)) got.add(i); });
    g.miss = (q.expect || []).filter((_, i) => !got.has(i));
    g.all = g.miss.length === 0;
    const row = myBubble(t);
    highlight(row, g.hits);
    if (g.all && !g.trap) {
      const result = tries ? "재교습" : "통과";
      addMark(row, tries ? "✓ 힌트 뒤 맞음" : "✓ 정답", "ok");
      boardAnswer(q.card, result); fbCard = q.card;
      const fxn = tries ? "okhint" : ["ok1", "ok2", "ok3"][qi % 3];
      const body = { html: "<b>모범 답장</b>\n" + paintAnswer(q, g) };
      await talkThenContinue(tries ? "re" : "ok", body, [["teacher", FX_TEXT[fxn], fxId(fxn)], ["teacher", q.why, key("y")]]);
      return { result, note: note || (tries ? "힌트 뒤 닿음" : ""), said: said.join(" ⏎ ") };
    }
    tries++;
    const gap = g.trap ? "함정 낱말 " + g.trapWord : "빈 칸: " + g.miss.map((x) => x[0]).join("·");
    if (!note.includes(gap)) note = note ? note + " / " + gap : gap;
    const mine = [...new Set(g.hits.map((w) => ownWord(t, w)))];
    if (tries === 1) {
      addMark(row, g.trap ? "함정" : "조금 더", "half");
      // 내 답을 보고 하는 말(녹음 없이 글로): 함정 낱말 → 짚은 낱말 → 빠진 칸 수 순서
      let react;
      if (g.trap) react = `「${ownWord(t, g.trapWord)}」, 거기가 함정이에요.` + (mine.length ? ` ${quote(mine)}도 짚으셨어요.` : "");
      else if (mine.length) react = `${quote(mine)}, 거기까지는 좋아요. ${g.miss.length > 1 ? "두 가지가" : "한 가지가"} 더 있어요.`;
      else react = "아직 핵심 말이 안 보여요.";
      const missIdx = (q.expect || []).map((_, i) => i).filter((i) => !got.has(i));
      const own = q.miss_hints && missIdx.length === 1 && q.miss_hints[missIdx[0]];   // 대본에 칸별 힌트가 있으면 그 칸 힌트
      await say("teacher", react + " 힌트 하나 드릴게요.", null);
      if (own) await say("teacher", own, null); else await say("teacher", q.hint, key("h") || q._hintAud);
      continue;
    }
    addMark(row, "✕", "no");
    boardAnswer(q.card, "미도출"); fbCard = q.card;
    const body = { html: (g.trap ? `함정: 「${escH(ownWord(t, g.trapWord))}」\n` : "") + "<b>모범 답장</b> <small>빨간 곳이 빠졌어요</small>\n" + paintAnswer(q, g) };
    const v = await talkThenContinue("no", body, [["teacher", FX_TEXT.reveal, fxId("reveal")], ["teacher", q.answer, key("r") || null], ["teacher", q.why, key("y")]], "제 답도 맞았어요");
    if (v === "self") return { result: "재교습", note: note + " / 스스로 맞음 표시", said: said.join(" ⏎ ") };
    return { result: "미도출", note, said: said.join(" ⏎ ") };
  }
  return null;
}


// ══ 새 글 = 우리 쇼츠 영상(11/29 행정사님 「우리 숏츠 영상으로 · 이해가 잘돼 · 복습은 저 여자분」) ══════════════
// 대본에 _video(창고가 720p로 줄여 암호 건 쇼츠)가 있으면 강의 화면에서 그 영상을 틀고, 끝나면 «영상에 없는 것»만 선생님이 짚고 카톡으로.
// 복습 단위·이어서 하기(문항 중간)는 영상 없이 선생님. 영상을 못 열면 멈추지 않고 그대로 다음으로.
const vid = $("vid");
let vidAbort = null;
function blessVideo() {        // 아이폰: 「공부 시작」 누름 안에서 한 번 틀어 둬야 나중에 소리 있게 저절로 재생된다
  try { if (vid.dataset.ok) return; vid.muted = false; vid.src = silentWavUrl(); const p = vid.play(); if (p) p.then(() => { vid.pause(); vid.dataset.ok = "1"; }).catch(() => { }); } catch { }
}
async function playShort(L) {
  $("capText").textContent = "쇼츠 영상 받는 중…";
  document.body.classList.add("mode-video");
  const raw = await rawAudio(L._video.id);
  rawCache.delete(L._video.id);
  if (!raw || !running) { document.body.classList.remove("mode-video"); return false; }
  const url = URL.createObjectURL(new Blob([raw], { type: "video/mp4" }));
  $("capText").textContent = "쇼츠로 먼저 봐요";
  vid.muted = !soundOn(); vid.src = url;
  const ok = await new Promise((resolve) => {
    let t = null;
    const done = (v) => { clearTimeout(t); vid.onended = vid.onerror = null; vidAbort = null; $("vPlay").hidden = true; resolve(v); };
    vid.onended = () => done(true); vid.onerror = () => done(false);
    vidAbort = () => done(false);
    $("vSkip").onclick = () => done(true);
    t = setTimeout(() => done(true), (L._video.sec + 8) * 1000);      // 끝 알림이 안 와도 멈추지 않게
    const go = () => vid.play().catch(() => { $("vPlay").hidden = false; });
    $("vPlay").onclick = () => { $("vPlay").hidden = true; vid.muted = !soundOn(); vid.play().catch(() => done(false)); };
    go();
  });
  try { vid.pause(); } catch { }
  vid.removeAttribute("src"); try { vid.load(); } catch { }
  URL.revokeObjectURL(url);
  document.body.classList.remove("mode-video");
  return ok;
}
// 강의 ↔ 카톡 넘기기(11/28 「설명과 의뢰인 묻는 부분 경계를 명확히」)
const CLIENTS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function toLecture() { document.body.classList.remove("mode-chat"); $("coach").classList.remove("show"); }
async function toChat(name, preview) {
  if (inChat()) return;
  $("toastName").textContent = name; $("toastText").textContent = preview || "";
  const t = $("toast"); t.classList.add("show"); ding();
  await sleep(1100);
  document.body.classList.add("mode-chat");
  await sleep(380);
  t.classList.remove("show");
}
// 이어서 하기(11/28 행정사님 「중간에 나가면 거기서부터 다시 이어서」) — 라인업은 문항을 마칠 때마다 자리를 저장한다
function getProgress() { try { const p = JSON.parse(store.get("progress", "null")); return p && pack && p.pack === pack.date ? p : null; } catch { return null; } }
function saveProgress(p) { store.set("progress", p ? JSON.stringify(p) : "null"); }
async function runSession(at) {
  const lessons = session.lessons, items = at ? at.items.slice() : [];
  const total = lessons.reduce((a, L) => a + L.questions.length, 0);
  let done = items.length;
  setProgress(done, total);
  const fxIds = Object.values((pack && pack.fx) || {});
  const li0 = at ? at.li : 0, qi0 = at ? at.qi : 0;
  await prepareLesson(lessons[li0], fxIds);
  prefetchRaw(lessons.slice(li0 + 1));
  if (!at) await fx("start");
  for (let li = li0; li < lessons.length && running; li++) {
    const L = lessons[li], A = L._audio || {};
    await prepareLesson(L, fxIds);
    $("boardTitle").textContent = L.title;
    $("roomHead").textContent = `${L.kind === "review" ? "복습" : "새 글"} · ${li + 1}/${lessons.length}`;
    const resumeMid = at && li === li0 && qi0 > 0;
    const who = "의뢰인 " + CLIENTS[li % 26];
    toLecture();
    chat.innerHTML = ""; $("kName").textContent = who; $("kSub").textContent = L.title;
    if (li > li0) await fx("nextunit");
    if (at && li === li0) divider("이어서 · " + L.title);
    boardClear();
    const useVid = !!(L._video && L.kind !== "review" && !resumeMid && running);
    if (useVid) { $("roomHead").textContent = `새 글 · 쇼츠 · ${li + 1}/${lessons.length}`; await playShort(L); }
    if (!L.intro.length && !useVid) boardAdd({ icon: "물음표", head: "꺼내 보기", text: "설명 없이 먼저 떠올려 보세요" });
    if (resumeMid) (L.board || []).forEach(boardAdd);          // 설명은 이미 들었다 — 카드만 다시 깔고 그 문항으로
    else for (let j = 0; j < L.intro.length && running; j++) {
      if (L.board && L.board[j]) boardAdd(L.board[j]);
      await say("teacher", L.intro[j], A[`${L.id}|i${j}`]);
    }
    if (lessons[li + 1]) lessonIds(lessons[li + 1]).forEach(decoded);
    if (lessons[li + 1] && lessons[li + 1]._video) rawAudio(lessons[li + 1]._video.id);    // 다음 단위 쇼츠도 뒤에서 미리 받는다    // 다음 단위는 질문 도는 동안 뒤에서 미리 푼다
    if (running && L.questions.length) await toChat(who, L.questions[resumeMid ? qi0 : 0].client[0].replace(/^의뢰인\s*[:：]\s*/, ""));
    for (let qi = resumeMid ? qi0 : 0; qi < L.questions.length && running; qi++) {
      const q = L.questions[qi];
      if (qi > (resumeMid ? qi0 : 0)) {          // 다음 질문은 빈 카톡방에서(12/5 행정사님 「문제 넘어갈 때 화면에 이전문제가 남아있는」)
        chat.innerHTML = ""; $("coach").classList.remove("show");
        divider(`질문 ${qi + 1}/${L.questions.length}`);
      }
      const r = await askQuestion(L, q, qi);
      if (!r) break;
      done++; setProgress(done, total);
      items.push({ unit: L.id, question: q.client[q.client.length - 1].replace(/^의뢰인\s*[:：]\s*/, "").slice(0, 80), result: r.result, note: r.note, said: r.said || "" });
      if (session.mode === "lineup") {
        const last = qi + 1 >= L.questions.length;
        saveProgress({ pack: pack.date, li: last ? li + 1 : li, qi: last ? 0 : qi + 1, items, total });
      }
    }
  }
  const complete = running && done >= total;
  toLecture();
  if (complete) { $("boardTitle").textContent = "오늘 공부 끝"; boardClear(); await fx("end"); }
  return { items, complete };
}

async function start(wikiSession, fresh) {
  unlockAudio(); blessVideo();
  if (!store.get("packKey") && $("pinIn").value) { if (!(await tryPin())) return; }
  if (!pack) { try { await openPack(); } catch (e) { lobbyError(e.message); return; } }
  session = wikiSession || lineupSession();
  if (!session.lessons.length) {
    lobbyError(session.mode === "wiki" || session.mode === "mini" ? "고른 쪽에 핵심 3줄이 없어요 — 다른 쪽을 골라 주세요." : "오늘 대본이 아직 안 올라왔어요 — 창고 브리핑에서 올려 드려요. 그동안 「위키에서 골라 공부」를 해 보세요.");
    return;
  }
  const at = !wikiSession && !fresh ? getProgress() : null;
  if (fresh && !wikiSession) saveProgress(null);
  const btn = $("btnCall"); btn.disabled = true; btn.textContent = "준비 중…";
  running = true; chat.innerHTML = ""; boardClear(); closePanel(); setProgress(0, 1); setComposer(false); toLecture(); $("capText").textContent = "";
  document.body.classList.add("on");
  keepAwake();
  let out = { items: [], complete: false };
  try { out = await runSession(at); }
  catch (e) { console.error(e); divider("문제가 생겼어요: " + e.message); }
  finally { btn.disabled = false; }
  if (session.mode === "lineup" && !out.complete) { leave(); refreshLobby(); return; }   // 중간에 나감 → 자리는 저장돼 있다
  if (session.mode === "lineup") saveProgress(null);
  finish(out.items);
  refreshLobby();
}
function leave() {
  running = false; stopSound(); if (vidAbort) vidAbort(); closePanel(); setComposer(false);
  if (typeResolve) { const r = typeResolve; typeResolve = null; r(null); }
  try { keepAlive && keepAlive.pause(); } catch { }
  try { wakeLock && wakeLock.release(); } catch { }
  document.body.classList.remove("on", "talking", "playing");
}
// 첫 화면 단추: 이어서 할 자리가 있으면 「이어서 하기」 + 「처음부터」·「여기까지 결과 보내기」
function refreshLobby() {
  const p = getProgress();
  const on = !!(p && (p.items.length || p.li || p.qi));
  const today = !pack || document.body.dataset.day === "study";
  const pk = pack ? mdw(pack.date) + " " : "";
  $("btnCall").textContent = on ? `${today ? "" : pk + "공부 "}이어서 하기 (${p.items.length}/${p.total || "?"}문항 마침)`
    : today ? "공부 시작" : `${pk}꾸러미 공부 열기`;
  $("resumeRow").hidden = !on;
}
$("btnRestart").addEventListener("click", () => start(null, true));
$("btnSendPart").addEventListener("click", () => {
  const p = getProgress(); if (!p || !p.items.length) { saveProgress(null); refreshLobby(); return; }
  session = lineupSession(); saveProgress(null); finish(p.items); refreshLobby();
});
let wakeLock = null;
async function keepAwake() { try { if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen"); } catch { } }
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && running) keepAwake(); });

function finish(items) {
  leave();
  if (!items || !items.length) return;
  const before = myStats();
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString();
  const today = now.slice(0, 10);
  if (session.mode === "mini") items = items.map((x) => (/^(발행|조달)-/.test(x.unit) ? { ...x, unit: "최소:" + x.unit } : x));   // 조달 계단(12/1)도 «최소:» 머리   // 7·14·30 달력과 따로 적게
  const rec = { id: now.replace(/[:.]/g, "-").slice(0, 19), at: now, date: today, mode: session.mode, label: session.label + " (카톡)",
    pack_date: pack.date, units: [...new Set(items.map((x) => x.unit))], items,
    next: items.filter((x) => x.result !== "통과").map((x) => x.unit + " " + x.note).join(" · ") || "모두 통과",
    driving: false, usage: {}, synced: false };
  saveRecord(rec);
  relaySend(rec).then(() => renderSyncNote(rec.id)).catch(() => renderSyncNote(rec.id));
  const list = $("resList"); list.innerHTML = "";
  for (const it of items) {
    const d = document.createElement("div"); d.className = "res";
    const tag = document.createElement("span"); tag.className = "tag " + (it.result === "통과" ? "ok" : it.result === "재교습" ? "re" : "no"); tag.textContent = it.result;
    const b = document.createElement("b"); b.textContent = it.unit + " ";
    d.append(tag, b, document.createTextNode(it.question));
    if (it.note) { d.append(document.createElement("br")); const s = document.createElement("small"); s.textContent = it.note; d.append(s); }
    list.append(d);
  }
  $("resCopy").value = [`# 말로 공부 결과 ${today} (${rec.label})`, "", ...items.map((it) => `- ${it.unit} [${it.result}] ${it.question} — ${it.note}`)].join("\n");
  renderSyncNote(rec.id);
  $("resGain").hidden = true;
  $("dlgResult").showModal();
  celebrate(before).catch(() => { });
}

function lobbyError(msg) { const el = $("lobbyErr"); el.textContent = "⚠️ " + msg; el.hidden = false; }

function lineupSession() {
  const by = Object.fromEntries((pack.lessons || []).filter((l) => (l.questions || []).every((q) => q.expect && q.client)).map((l) => [l.id, l]));
  const units = pack.units.map((u) => ({ id: u.id || "발행-" + u.n, title: u.title, seat: u.seat })).filter((u) => by[u.id]);   // id = 발행-N 또는 조달-NN(12/1)
  return { mode: "lineup", label: `${pack.date} 라인업`, units, lessons: units.map((u) => by[u.id]) };
}

// ══ 기록: 휴대폰 보관 + 메일 한 번으로 창고에 ════════════════════════════════════════
function records() { try { return JSON.parse(store.get("records", "[]")); } catch { return []; } }
function saveRecord(rec) { const r = records().filter((x) => x.id !== rec.id); r.unshift(rec); store.set("records", JSON.stringify(r.slice(0, 200))); }
function b64utf8(s) { const bytes = new TextEncoder().encode(s); let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b))); return btoa(bin); }
const MAIL_MARK = "----말로공부-기록----";
function mailRecord(rec) {
  const to = store.get("mailTo");
  const compact = { id: rec.id, date: rec.date, mode: rec.mode, label: rec.label, pack_date: rec.pack_date, driving: rec.driving, next: rec.next,
    items: rec.items.map((it) => [it.unit, it.result, it.question.slice(0, 80), it.note.slice(0, 120)]) };
  const memo = rec.items.map((it) => `- ${it.unit} [${it.result}] ${it.question}`).join("\n");
  const body = `말로 공부 결과 ${rec.date} (${rec.label})\n이 메일은 보내기만 누르시면 됩니다. 창고가 읽어서 학습 기록에 넣어요.\n\n${memo}\n\n${MAIL_MARK}\n${b64utf8(JSON.stringify(compact))}\n${MAIL_MARK}`;
  location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent("[말로공부] " + rec.id)}&body=${encodeURIComponent(body)}`;
  rec.mailed = true; saveRecord(rec);
}

// ══ 결과 자동 전송(11/28 저녁 「결과 자동 전송」 승인) ═══════════════════════════════════════
// 공부를 마치면 결과를 꾸러미 열쇠로 잠가(AES-GCM) 무료 중계 ntfy.sh 에 저절로 올린다. 메일 「보내기」 누를 일 없음.
//  - 주제 이름은 열쇠에서 뽑은 해시 → 열쇠 없이는 모르고, 중계엔 암호문만 남는다.
//  - 3일 늦춤 배달(delay=3d)로 올려 창고가 최대 3일 반 동안 읽는다(창고는 sched=1 로 미리 읽음).
//  - 창고가 받으면 같은 주제에 「SVACK|id」를 올린다 → 휴대폰은 받음 표시가 올 때까지 기록을 갖고 있다가 60시간마다 다시 올린다.
//  - 중계가 안 되면 메일 단추가 예비로 나온다.
const RELAY = "https://ntfy.sh/";
const RESEND_MS = 60 * 3600 * 1000;
function hexOf(buf) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
function b64of(buf) { let bin = ""; new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b))); return btoa(bin); }
async function relayTopic() {
  const k = store.get("packKey"); if (!k) return null;
  return "sv-" + hexOf(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("study-voice-relay:" + k))).slice(0, 28);
}
async function sealRecord(rec) {
  const compact = { id: rec.id, date: rec.date, mode: rec.mode, label: rec.label, pack_date: rec.pack_date, driving: rec.driving, next: rec.next,
    items: rec.items.map((it) => [it.unit, it.result, (it.question || "").slice(0, 80), (it.note || "").slice(0, 120), (it.said || "").slice(0, 400)]) };   // 다섯째 = 쓴 답(12/5 · 창고가 다시 채점)
  let data = new TextEncoder().encode(JSON.stringify(compact)), flag = "p";
  if (typeof CompressionStream === "function") {
    try { data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); flag = "z"; } catch { }
  }
  const key = await crypto.subtle.importKey("raw", b64url(store.get("packKey")), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return flag + "." + b64of(iv) + "." + b64of(ct);
}
async function relayPost(topic, text) {
  const r = await fetch(RELAY + topic + "?delay=3d", { method: "POST", body: text });
  if (!r.ok) throw new Error("중계 " + r.status);
}
async function relaySend(rec) {
  const topic = await relayTopic(); if (!topic) return;
  rec.relay = rec.relay || {};
  try {
    const blob = await sealRecord(rec), N = 3800, n = Math.ceil(blob.length / N);
    for (let i = 0; i < n; i++) await relayPost(topic, `SV1|${rec.id}|${i}|${n}|${blob.slice(i * N, (i + 1) * N)}`);
    rec.relay.sentAt = Date.now(); rec.relay.err = "";
  } catch (e) { rec.relay.err = String((e && e.message) || e).slice(0, 80); }
  const cur = records().find((x) => x.id === rec.id) || rec; cur.relay = rec.relay; saveRecord(cur);
}
let relayBusy = false;
async function relayCheck() {          // 앱 열 때: 받음 표시 확인 → 못 받은 기록만 다시 올림
  if (relayBusy) return; relayBusy = true;
  try {
    const topic = await relayTopic(); if (!topic) return;
    const pend = records().filter((x) => x.date >= "2026-11-28" && !x.synced && !(x.relay && x.relay.acked));
    if (!pend.length) return;
    const r = await fetch(RELAY + topic + "/json?poll=1&since=all&sched=1", { cache: "no-store" });
    const acks = new Set((await r.text()).split("\n").map((l) => { try { return JSON.parse(l).message || ""; } catch { return ""; } })
      .filter((m) => m.startsWith("SVACK|")).map((m) => m.split("|")[1]));
    for (const rec of pend) {
      if (acks.has(rec.id)) { rec.relay = { ...(rec.relay || {}), acked: Date.now() }; saveRecord(rec); continue; }
      if (!rec.relay || !rec.relay.sentAt || Date.now() - rec.relay.sentAt > RESEND_MS) await relaySend(rec);
    }
  } catch { } finally { relayBusy = false; }
}
let syncing = false;
async function syncRecords() {       // GitHub 기록 열쇠가 있을 때만(지금은 안 씀 — 메일이 기본)
  const token = store.get("logToken");
  if (!token || syncing) return;
  syncing = true;
  try {
    for (const rec of records().filter((x) => !x.synced)) {
      const body = { ...rec }; delete body.synced;
      const r = await fetch(`https://api.github.com/repos/${LOG_REPO}/contents/sessions/${rec.id}.json`, {
        method: "PUT", headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
        body: JSON.stringify({ message: `말로 공부 ${rec.date} ${rec.mode}`, content: b64utf8(JSON.stringify(body, null, 1)) }),
      });
      if (r.ok || r.status === 422) { rec.synced = true; saveRecord(rec); } else if ([401, 403, 404].includes(r.status)) break;
    }
  } catch { } finally { syncing = false; }
}
function renderSyncNote(id) {
  const rec = records().find((x) => x.id === id);
  const el = $("resSync");
  const rl = (rec && rec.relay) || {};
  $("btnSend").hidden = !store.get("mailTo") || !!store.get("logToken") || !!rl.sentAt || !!rl.acked || !rl.err;
  el.classList.remove("sent");
  if (rl.acked || rl.sentAt) { el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>전송 완료'; el.classList.add("sent"); }
  else if (!rl.err && store.get("packKey")) el.textContent = "전송 중…";
  else if (rec && rec.synced) el.textContent = "✅ 창고로 보냈어요 — 다음 브리핑 때 학습 원장·노션에 들어가고 복습 날짜가 잡혀요.";
  else if (!store.get("mailTo")) el.textContent = "⚠️ 받을 메일 주소가 없어요 — 아래 글을 복사해 창고에 붙여 주세요.";
  else if (rec && rec.mailed) el.textContent = "✉️ 메일 앱을 열었어요 — 거기서 「보내기」를 누르셨으면 끝이에요. 다음 브리핑 때 학습 원장·노션에 들어가요.";
  else el.textContent = "⚠️ 전송 안 됨 — 앱을 다시 열면 또 보내요";
}

// ══ 암호 꾸러미 ═══════════════════════════════════════════════════════════════════
function b64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function b64url(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return b64(s); }
async function openEnc(path) {
  const keyStr = store.get("packKey");
  if (!keyStr) throw new Error("꾸러미 열쇠가 없어요 — 비밀번호 숫자를 눌러 주세요");
  const res = await fetch(path + "?t=" + Date.now(), { cache: "no-store" }).catch(() => fetch(path));
  if (!res.ok) throw new Error("파일을 못 받았어요: " + path);
  const box = await res.json();
  const key = await crypto.subtle.importKey("raw", b64url(keyStr), "AES-GCM", false, ["decrypt"]);
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(box.iv) }, key, b64(box.data)))); }
  catch { throw new Error("꾸러미 열쇠가 맞지 않아요"); }
}
// ══ 오늘이 무슨 날인가(12/5 행정사님 「왜 어제랑 똑같은 문제야? 업데이트 왜 안 돼?」 · 「블로그처럼 3~7일분 미리 넣어놔야 하는 거 아냐?」) ══
// 꾸러미는 굽는 날(화·목·토)부터 다음 공부 날 전날까지를 맡는다(pack.days — 토: 토 본 공부·일 쉼·월 최소판).
// 로비는 «꾸러미 날짜»와 «오늘»을 나눠 말한다 — 지난 꾸러미의 라인업을 «오늘»이라고 부르지 않는다.
const DOW = "일월화수목금토";
const tzOff = () => new Date().getTimezoneOffset() * 60000;
const isoAgo = (n) => new Date(Date.now() - n * 864e5 - tzOff()).toISOString().slice(0, 10);
const todayISO = () => isoAgo(0);
const dowOf = (iso) => new Date(iso + "T00:00:00Z").getUTCDay();
const mdw = (iso) => `${iso.slice(5).replace("-", "/")}(${DOW[dowOf(iso)]})`;
function nextStudyAfter(iso) {
  const wd = (pack && pack.study_wd) || [2, 4, 6];
  for (let n = 1; n <= 8; n++) { const d = new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10); if (wd.includes(dowOf(d))) return d; }
  return null;
}
function dayInfo() {
  const t = todayISO(), days = (pack.days && pack.days.length) ? pack.days : [{ date: pack.date, kind: "study" }];
  const e = days.find((d) => d.date === t);
  const rest = (pack.rest_wd || [0]).includes(dowOf(t)), study = ((pack && pack.study_wd) || [2, 4, 6]).includes(dowOf(t));
  const kind = e ? e.kind : rest ? "rest" : (study && t > pack.date) ? "missing" : "mini";
  const next = (pack.next_study && t < pack.next_study) ? pack.next_study : nextStudyAfter(t);
  return { t, kind, inPack: !!e, stale: !e && t > pack.date, next };
}
let lobbyDay = "", lobbyAt = 0;
function renderLobby() {
  const s = lineupSession(), D = dayInfo();
  const nQ = s.lessons.reduce((a, L) => a + L.questions.length, 0);
  const pk = mdw(pack.date), td = mdw(D.t), nx = D.next ? mdw(D.next) : "";
  const today = D.kind === "study" && D.t === pack.date;
  document.body.dataset.day = today ? "study" : D.kind;
  if (today) {
    $("packInfo").textContent = `${pk} 꾸러미 · ${s.units.length}단위 · ${nQ}문항`;
    $("lobbyTitle").innerHTML = s.units.length ? `행정사님,<br>오늘 ${s.units.length}단위 해요` : "행정사님,<br>오늘 대본은 준비 중이에요";
  } else if (D.kind === "rest") {
    $("packInfo").textContent = `오늘 ${td} 쉼 · ${pk} 꾸러미` + (nx ? ` · 다음 공부 ${nx}` : "");
    $("lobbyTitle").innerHTML = "행정사님,<br>오늘은 쉬는 날이에요";
  } else if (D.kind === "missing") {
    $("packInfo").textContent = `가진 꾸러미 ${pk} · 오늘 ${td}`;
    $("lobbyTitle").innerHTML = "행정사님,<br>오늘 꾸러미가 아직 안 왔어요";
  } else {
    $("packInfo").textContent = `오늘 ${td} 최소판 · ` + (D.stale ? `가진 꾸러미 ${pk}` : `${pk} 꾸러미`) + (nx ? ` · 다음 본 공부 ${nx}` : "");
    $("lobbyTitle").innerHTML = "행정사님,<br>오늘은 3문항만 해요";
  }
  const st = $("lobbyStats"); st.innerHTML = "";
  const nNew = s.lessons.filter((L) => L.kind === "new").length;
  const rows = today ? (s.units.length ? [["새 글", nNew + "편"], ["복습", s.units.length - nNew + "단위"], ["걸리는 시간", "약 " + Math.round(nQ * 1.3) + "분"]] : [])
    : D.kind === "mini" ? [["오늘", "3문항"], ["걸리는 시간", "약 2분"], ["다음 본 공부", nx || "-"]]
    : D.kind === "missing" ? [["오늘", "3문항만"], ["꾸러미", "준비 중"], ["위키 공부", "열려 있어요"]] : [];
  for (const [a, b] of rows) {
    const d = document.createElement("div"); d.innerHTML = "<small></small><b></b>"; d.firstChild.textContent = a; d.lastChild.textContent = b; st.append(d);
  }
  st.hidden = !rows.length;
  // 단추: 오늘이 본 공부 날이면 「공부 시작」이 앞 · 아니면 「3문항만」이 앞(일요일은 최소판 없음)
  const call = $("btnCall"), mini = $("btnMini");
  call.className = today ? "call" : "ghost"; mini.className = today ? "ghost" : "call";
  mini.hidden = D.kind === "rest";
  call.hidden = D.kind === "rest";      // 일요일은 쉼 — 공부 단추를 아예 안 낸다(쉬는 날 기록이 원장·계획서에 들어가지 않게)
  mini.textContent = today ? "3문항만 · 2분" : "3문항만 · 2분 시작";
  if (today) $("resumeRow").after(mini); else call.before(mini);
  lobbyDay = D.t; lobbyAt = Date.now();
  refreshLobby();
}
async function openPack() {
  pack = await openEnc("pack.enc");
  renderLobby();
  $("lobbyErr").hidden = true;
  try {
    const old = JSON.parse(store.get("progress", "null"));
    if (old && old.pack !== pack.date) {
      if (old.items && old.items.length) {
        const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString();
        saveRecord({ id: now.replace(/[:.]/g, "-").slice(0, 19), at: now, date: now.slice(0, 10), mode: "lineup", label: old.pack + " 라인업 (카톡 · 중간까지)",
          pack_date: old.pack, units: [...new Set(old.items.map((x) => x.unit))], items: old.items,
          next: old.items.filter((x) => x.result !== "통과").map((x) => x.unit + " " + x.note).join(" · ") || "모두 통과", driving: false, usage: {}, synced: false });
      }
      saveProgress(null);
    }
  } catch { }
  renderLobby();
  renderMeCard(); ensureWikiIndex().then(renderMeCard);
  return pack;
}
// 앱을 며칠 켜 둔 채 다시 열면(홈 화면 앱) 날이 바뀌었거나 30분이 지났을 때 꾸러미를 새로 받아 로비를 다시 쓴다(12/5)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || running || !pack || !store.get("packKey")) return;
  if (document.querySelector("dialog[open]")) return;
  if (lobbyDay !== todayISO() || Date.now() - lobbyAt > 30 * 60000) openPack().catch(() => { });
});

// ══ 위키에서 골라 공부 — 쪽마다 «핵심 3줄 카드 → 의뢰인 질문 → 셋째 줄(놓치기 쉬운 점) 고르기» ═══════════
const WIKI_MAX = 3;
let wikiPicked = [];
function wikiPast(name) {
  const id = "위키:" + name;
  const led = ((pack && pack.history && pack.history.wiki) || []).filter((r) => r.page === name).map((r) => [r.date, r.result]);
  const loc = records().filter((r) => !r.synced).flatMap((r) => r.items.filter((it) => it.unit === id).map((it) => [r.date, it.result]));
  return [...led, ...loc];
}
async function openWikiPicker() {
  try { if (!pack) await openPack(); if (!wikiIndex) wikiIndex = await openEnc("wiki/index.enc"); }
  catch (e) { lobbyError(e.message); return; }
  wikiPicked = []; renderWikiCats(); $("dlgWiki").showModal();
}
function renderWikiCats() {
  const box = $("wikiList"); box.innerHTML = ""; $("wikiTitle").textContent = "위키에서 골라 공부"; $("wikiBack").hidden = true; $("wikiGo").hidden = true;
  for (const c of wikiIndex.cats) {
    const b = document.createElement("button"); b.className = "row-btn";
    const done = c.pages.filter((p) => wikiPast(p.name).length).length;
    b.innerHTML = "<span class='t'></span><span class='s'></span>";
    b.querySelector(".t").textContent = c.cat; b.querySelector(".s").textContent = `${c.pages.length}쪽${done ? ` · 공부한 쪽 ${done}` : ""}`;
    b.addEventListener("click", () => renderWikiPages(c));
    box.append(b);
  }
}
function renderWikiPages(c) {
  const box = $("wikiList"); box.innerHTML = ""; $("wikiTitle").textContent = c.cat; $("wikiBack").hidden = false; $("wikiGo").hidden = false;
  const upd = () => { $("wikiGo").textContent = wikiPicked.length ? `고른 ${wikiPicked.length}쪽으로 공부 시작` : `쪽을 골라 주세요 (최대 ${WIKI_MAX})`; $("wikiGo").disabled = !wikiPicked.length; };
  for (const p of c.pages) {
    const lab = document.createElement("label"); lab.className = "pick";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = wikiPicked.some((x) => x.name === p.name);
    cb.addEventListener("change", () => {
      if (cb.checked) { if (wikiPicked.length >= WIKI_MAX) { cb.checked = false; return; } wikiPicked.push({ ...p, cat: c.cat }); }
      else wikiPicked = wikiPicked.filter((x) => x.name !== p.name);
      upd();
    });
    const past = wikiPast(p.name), last = past[past.length - 1];
    const txt = document.createElement("span"); txt.innerHTML = "<b></b><small></small>";
    txt.querySelector("b").textContent = p.name.replace(/_/g, " ") + (p.hub ? " (지도)" : "");
    txt.querySelector("small").textContent = (last ? `지난 ${last[0].slice(5)} ${last[1] || ""} · ` : "") + p.gist;
    lab.append(cb, txt); box.append(lab);
  }
  upd();
}
const STOP = new Set(["그리고", "하지만", "경우", "때문", "있는", "없는", "하는", "되는", "이런", "그런", "이것", "그것", "수도", "것은", "것이", "등의", "다른", "같은", "모든", "반드시", "먼저", "실제", "실무", "포인트", "놓치기", "쉬운"]);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
// 핵심 줄 앞의 꼬리표(「이 지식의 실무적 의미:」 등)는 글에서 뗀다 — 답장 후보에 남으면 어느 줄인지 티가 난다
const unlabel = (t) => (t || "").replace(/^\s*(이 지식의\s*)?(실무적 의미|다른 영역과의 연결 가능성|연결 가능성|놓치기 쉬운 포인트|놓치기 쉬운 점)\s*[:：]\s*/, "");
function wikiLesson(p) {
  const id = "위키:" + p.name, title = p.name.replace(/_/g, " "), A = {};
  const co = p.co.map(unlabel);
  co.forEach((_, i) => (A[`${id}|i${i}`] = p.ca && p.ca[i]));
  const heads = [["전구", "실무 포인트"], ["지도핀여럿", "이어지는 곳"], ["경고", "놓치기 쉬운 점"]];
  const board = co.map((t, i) => ({ icon: heads[i % 3][0], head: heads[i % 3][1], text: cut(t, 40) }));
  const third = (x) => unlabel(x.co[2] || x.co[x.co.length - 1]);
  const key = third(p);
  // 오답 = 같은 카테고리 다른 쪽의 같은 줄(다른 주제의 맞는 말 — «이 쪽 이야기인가»를 가린다). 길이로 티 나지 않게 셋 다 같은 길이로 자른다.
  const pool = wikiIndex.cats.flatMap((c) => c.pages.map((x) => ({ ...x, cat: c.cat }))).filter((x) => x.name !== p.name && x.co && x.co.length && !x.hub);
  const same = shuffle(pool.filter((x) => x.cat === p.cat)), other = shuffle(pool.filter((x) => x.cat !== p.cat));
  const wrong = [...same, ...other].slice(0, 2).map((x) => ({ text: cut(third(x), 96), ok: false, why: `그건 「${x.name.replace(/_/g, " ")}」 쪽 이야기예요.` }));
  // 전에 공부한 쪽이면 설명을 건너뛰고 바로 묻는다(꺼내 보기 먼저 — 망각곡선) · 처음이면 핵심 3줄을 먼저 듣는다
  const seen = wikiPast(p.name).length > 0;
  return { id, title, kind: seen ? "review" : "new", intro: seen ? [] : co, board: seen ? [] : board, _audio: A, _seen: seen, _board: board,
    questions: [{ _wiki: true, _min: 2, client: [`행정사님, ${title} 건으로 여쭤봐요. 제가 제일 조심해야 할 게 뭘까요?`],
      expect: [[...new Set((key.match(/[가-힣A-Za-z0-9]{2,}/g) || []).map((w) => w.replace(/(은|는|이|가|을|를|에|의|도|로|으로|에서|부터|까지|하고|하면|해야|한다|된다|입니다|있다|없다)$/, "")).filter((w) => w.length >= 2 && !STOP.has(w)))]],
      choices: [{ text: cut(key, 96), ok: true }, ...wrong], card: { icon: "경고", head: "놓치기 쉬운 점", text: cut(key, 44) },
      hint: co[0], _hintAud: p.ca && p.ca[0], answer: key, why: "" }] };
}
async function startWiki() {
  if (!wikiPicked.length) return;
  const ps = wikiPicked.filter((p) => p.co && p.co.length);
  const sess = { mode: "wiki", label: "위키 " + wikiPicked.map((p) => p.name).join("·").slice(0, 60),
    units: ps.map((p) => ({ id: "위키:" + p.name, title: p.name.replace(/_/g, " "), seat: "위키" })), lessons: ps.map(wikiLesson) };
  $("dlgWiki").close();
  start(sess);
}

// ══ 3문항 최소판(11/28 학습 루틴 조사 → 「이대로 진행」) ═══════════════════════════════
// 월~토 매일, 정해 둔 신호 뒤 2~3분. 이것만 해도 «공부한 날». 다음 날 첫 복습(1일 차)을 겸한다.
// 고르는 순서: 최근 7일 라인업에서(문항마다 가장 최근 결과) ① 미도출 ② 재교습 ③ 통과 — 같은 칸이면 최근 것 먼저 → 모자라면 ④ 전에 공부한 위키 쪽 → ⑤ 위키 아무 쪽.
// 🔁 최근 7일 이 휴대폰에서 최소판으로 낸 문항·위키 쪽은 다시 내지 않는다(12/5 행정사님 「왜 어제랑 똑같은 문제야?」 — 최소판 결과를 안 세서 같은 셋이 날마다 나왔다).
// 지난 판 문항도 고를 수 있게 꾸러미에 지난 2판 대본(pack.pool)이 함께 실린다.
// 새 글은 첫 교습 전이면 넣지 않는다(설명 없이 묻지 않음 — 첫 교습은 화·목·토 본 공부 자리).
// 기록은 «최소:발행-N»으로 보내 창고가 7·14·30 달력과 따로 적는다(복습 간격·졸업 셈을 흔들지 않게).
const MINI_N = 3;
const MINI_RANK = { "미도출": 0, "재교습": 1, "통과": 2 };
function remapLesson(L, idxs) {        // 문항 일부만 쓸 때 녹음 열쇠(…|q<번호>…)를 새 번호로 옮긴다
  const A = {}, src = L._audio || {};
  idxs.forEach((oi, k) => {
    for (const [key, v] of Object.entries(src)) { const m = key.match(/^(.*\|q)(\d+)(\D.*)?$/); if (m && +m[2] === oi) A[m[1] + k + (m[3] || "")] = v; }
  });
  return { ...L, kind: "review", intro: [], board: [], _audio: A, questions: idxs.map((i) => L.questions[i]) };
}
const MINI_WINDOW = 7;
// 최소판에 낸 문항을 다시 내기까지 쉬는 날 수 — 결과에 따라(12/5 행정사님 「자주 틀리는 건 일정기간 이후에 보여주고 잘 맞추는 건 좀 더 뒤에」)
const MINI_REST = { "미도출": 2, "재교습": 4, "통과": 7 };
function miniRecent() {                // 아직 쉬는 중인 최소판 문항 — "단위|문항" · "위키:쪽"(가장 최근 최소판 결과 기준)
  const out = new Set(), seen = new Set();
  for (const r of records()) {          // 최근 기록이 앞
    if (r.mode !== "mini") continue;
    for (const it of r.items || []) {
      const u = (it.unit || "").replace(/^최소:/, ""), k = u.startsWith("위키:") ? u : u + "|" + it.question;
      if (seen.has(k)) continue; seen.add(k);
      if ((r.date || "") >= isoAgo(MINI_REST[it.result] ?? 7)) out.add(k);
    }
  }
  return out;
}
async function miniSession() {
  const ok = (l) => (l.questions || []).length && l.questions.every((q) => q.expect && q.client);
  const qText = (q) => q.client[q.client.length - 1].replace(/^의뢰인\s*[:：]\s*/, "").slice(0, 80);
  const byQ = new Map();                 // "단위|문항 글" → [대본, 문항 번호] — 오늘 판이 먼저(같은 문항이면 오늘 녹음)
  for (const L of [...(pack.lessons || []), ...(pack.pool || [])].filter(ok)) L.questions.forEach((q, qi) => { const k = L.id + "|" + qText(q); if (!byQ.has(k)) byQ.set(k, [L, qi]); });
  const since = isoAgo(MINI_WINDOW), recent = miniRecent();
  const cand = new Map();               // "단위|문항 글" → {순위, 날짜} — 기록은 최근 것이 앞(saveRecord 가 앞에 넣음)이라 처음 본 결과 = 가장 최근 결과
  for (const r of records()) {
    if (r.mode !== "lineup" || (r.date || "") < since) continue;
    for (const it of r.items || []) {
      const k = it.unit + "|" + it.question;
      if (cand.has(k) || recent.has(k) || !byQ.has(k)) continue;
      cand.set(k, { rank: MINI_RANK[it.result] ?? 2, date: r.date || "" });
    }
  }
  const picked = shuffle([...cand.entries()]).sort((a, b) => a[1].rank - b[1].rank || (a[1].date < b[1].date ? 1 : a[1].date > b[1].date ? -1 : 0))
    .slice(0, MINI_N).map(([k]) => byQ.get(k));
  const byLesson = new Map();
  for (const [L, qi] of picked) byLesson.set(L, [...(byLesson.get(L) || []), qi]);
  const lessons = [...byLesson.entries()].map(([L, idxs]) => remapLesson(L, idxs.sort((a, b) => a - b)));
  let left = MINI_N - picked.length;
  if (left > 0) {
    await ensureWikiIndex();
    const pages = wikiIndex ? wikiIndex.cats.flatMap((c) => c.pages.map((x) => ({ ...x, cat: c.cat }))).filter((x) => x.co && x.co.length && !x.hub && !recent.has("위키:" + x.name) && !/출입국|비자/.test(x.cat)) : [];   // 출입국 공부는 접음(10/2~)
    const seen = shuffle(pages.filter((p) => wikiPast(p.name).length)), fresh = shuffle(pages.filter((p) => !wikiPast(p.name).length));
    for (const p of [...seen, ...fresh].slice(0, left)) lessons.push(wikiLesson(p));
  }
  return { mode: "mini", label: "최소판 3문항", units: lessons.map((L) => ({ id: L.id, title: L.title, seat: "최소" })), lessons };
}
async function startMini() {
  unlockAudio();
  if (!store.get("packKey") && $("pinIn").value) { if (!(await tryPin())) return; }
  if (!pack) { try { await openPack(); } catch (e) { lobbyError(e.message); return; } }
  const s = await miniSession();
  if (!s.lessons.length) { lobbyError("최소판에 낼 문항을 못 찾았어요 — 「위키에서 골라 공부」를 해 보세요."); return; }
  start(s);
}

// ══ 기록 화면 ═════════════════════════════════════════════════════════════════════
function renderHistory(tab) {
  document.querySelectorAll("#histTabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
  const box = $("histBody"); box.innerHTML = "";
  const h = (pack && pack.history) || { units: [], days: [], wiki: [] };
  const local = records();
  if (tab === "days") {
    const map = {}; for (const d of h.days) map[d.date] = d.n;
    for (const r of local.filter((x) => !x.synced)) map[r.date] = (map[r.date] || 0) + r.items.length;
    const grid = document.createElement("div"); grid.className = "cal";
    for (const w of "월화수목금토일") { const e = document.createElement("div"); e.className = "wd"; e.textContent = w; grid.append(e); }
    const today = new Date();
    const back = 35 + ((today.getDay() + 6) % 7);
    for (let i = back; i >= 0; i--) {
      const d = new Date(today); d.setDate(d.getDate() - i);
      const k = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      const c = document.createElement("div"); c.className = "day" + (map[k] ? " on" : "") + (d.getDay() === 0 ? " sun" : "");
      c.innerHTML = "<i></i><b></b>"; c.querySelector("i").textContent = k.slice(8); c.querySelector("b").textContent = map[k] ? map[k] : "";
      grid.append(c);
    }
    const sat = Object.keys(map).filter((k) => (today - new Date(k)) / 864e5 < 28).length;
    const p = document.createElement("p"); p.className = "note"; p.textContent = `최근 4주 공부한 날 ${sat}일 · 숫자는 그날 푼 문항 수(창고 원장 + 아직 안 넘어간 이 휴대폰 기록)`;
    box.append(p, grid);
  } else if (tab === "units") {
    const us = [...h.units].filter((u) => u["공정"] !== "중단(출입국)").sort((a, b) => (a["다음 인출"] || "9") < (b["다음 인출"] || "9") ? -1 : 1);
    const p = document.createElement("p"); p.className = "note";
    const cnt = (s) => us.filter((u) => u["공정"] === s).length;
    p.textContent = `발행글 ${us.length}개 · 등록만 ${cnt("등록만")} · 첫 인출 ${cnt("첫 인출")} · 정착 후보 ${cnt("정착 후보")} — 다음 인출이 빠른 순`;
    box.append(p);
    for (const u of us) {
      const d = document.createElement("div"); d.className = "res";
      const dots = (u["기록"] || []).slice(-6).map((x) => x[1] === "통과" ? "🟢" : x[1] === "재교습" ? "🟠" : x[1] === "미도출" ? "🔴" : "⚪").join("");
      d.innerHTML = "<b></b> <span class='tag'></span><br><small></small>";
      d.querySelector("b").textContent = u["단위"].replace(/\s*[①②].*$/, "").slice(0, 60);
      d.querySelector(".tag").textContent = u["공정"];
      d.querySelector("small").textContent = `다음 ${u["다음 인출"] ? u["다음 인출"].slice(5) : "—"} · ${u["인출 횟수"]}회 ${dots}${u["지정 메모"] ? " · " + u["지정 메모"].slice(0, 50) : ""}`;
      box.append(d);
    }
  } else {
    if (!local.length) { box.textContent = "이 휴대폰에서 한 공부 기록이 아직 없어요."; return; }
    for (const r of local) {
      const d = document.createElement("div"); d.className = "res";
      const ok = r.items.filter((x) => x.result === "통과").length;
      d.innerHTML = "<b></b> <span class='tag'></span><br><small></small>";
      d.querySelector("b").textContent = `${r.date.slice(5)} ${r.mode === "wiki" ? "위키" : r.mode === "mini" ? "최소판" : "라인업"} · ${r.items.length}문항 통과 ${ok}`;
      d.querySelector(".tag").textContent = r.synced ? "창고로 보냄" : r.mailed ? "메일 열었음" : "아직 휴대폰에만 — 눌러서 보내기";
      d.querySelector(".tag").className = "tag " + (r.synced || r.mailed ? "ok" : "re");
      d.querySelector("small").textContent = r.items.map((x) => `${x.unit} ${x.result}`).join(" · ");
      if (!r.synced && store.get("mailTo")) { d.style.cursor = "pointer"; d.addEventListener("click", () => mailRecord(r)); }
      box.append(d);
    }
  }
}


// ══ 나의 성과(11/28 행정사님 「내 학습량·위키를 얼마나 학습했는지 성과·성취를 볼 메뉴 — 지속할 수 있는 오락적 요소」) ══
// 경험치·레벨(칭호) · 위키 지식 지도(분야마다 익힌 쪽) · 이번 주 목표(화·목·토 3일)·연속 주 · 도장(점토 아이콘, 못 딴 건 흐리게)
// 재료: 창고 원장(꾸러미 history — 공부한 날별 결과·발행글 기록·위키 기록·발행글→근거 위키) + 아직 창고에 안 넘어간 이 휴대폰 기록
const RES_XP = { "통과": 10, "재교습": 6, "미도출": 2 };
const TITLES = [[1, "새내기"], [3, "수습"], [6, "실무"], [10, "베테랑"], [15, "전문가"], [21, "명인"]];
function levelOf(xp) {
  let lv = 1, need = 120, left = xp;
  while (left >= need) { left -= need; lv++; need = 120 + lv * 30; }
  const title = TITLES.filter(([l]) => lv >= l).pop()[1] + " 행정사";
  return { lv, title, cur: left, need };
}
const LEARNED = new Set(["통과", "재교습"]);
async function ensureWikiIndex() { if (!wikiIndex) { try { wikiIndex = await openEnc("wiki/index.enc"); } catch { } } return wikiIndex; }
function myStats() {
  const h = (pack && pack.history) || { units: [], days: [], wiki: [], unit_wiki: {} };
  const days = {};
  for (const d of h.days || []) days[d.date] = { n: d.n, "통과": d["통과"] || 0, "재교습": d["재교습"] || 0, "미도출": d["미도출"] || 0 };
  const lastLedger = Object.keys(days).sort().pop() || "";
  const learnedUnits = new Set(), learnedWiki = new Set();
  for (const u of h.units || []) if ((u["기록"] || []).some((x) => LEARNED.has(x[1]))) learnedUnits.add("발행-" + u["번호"]);
  for (const w of h.wiki || []) if (LEARNED.has(w.result)) learnedWiki.add(w.page);
  let perfect = 0;
  for (const r of records()) {
    const fresh = r.date > lastLedger;     // 원장에 아직 안 들어간 날만 더한다(두 번 세지 않게)
    if (r.items.length >= 5 && r.items.every((x) => x.result === "통과")) perfect++;
    for (const it of r.items) {
      if (fresh) { const d = days[r.date] = days[r.date] || { n: 0, "통과": 0, "재교습": 0, "미도출": 0 }; d.n++; if (d[it.result] !== undefined) d[it.result]++; }
      if (LEARNED.has(it.result)) { if (it.unit.startsWith("위키:")) learnedWiki.add(it.unit.slice(3)); else learnedUnits.add(it.unit.replace(/^최소:/, "")); }
    }
  }
  for (const u of learnedUnits) for (const pg of (h.unit_wiki || {})[u] || []) learnedWiki.add(pg);
  let xp = 0, totalQ = 0, firstPass = 0, reteach = 0;
  for (const d of Object.values(days)) { totalQ += d.n; firstPass += d["통과"]; reteach += d["재교습"]; xp += d["통과"] * 10 + d["재교습"] * 6 + d["미도출"] * 2; }
  const studyDates = Object.keys(days).filter((k) => days[k].n > 0).sort();
  xp += studyDates.length * 15;                                   // 공부한 날 보너스
  // 주(월~일) — 이번 주 공부한 날 · 3일 채운 주가 몇 주 이어졌나
  const monday = (dt) => { const d = new Date(dt); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return d.toISOString().slice(0, 10); };
  const weeks = {}; for (const k of studyDates) { const w = monday(k + "T12:00:00"); weeks[w] = (weeks[w] || 0) + 1; }
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
  const thisW = monday(today.toISOString().slice(0, 10) + "T12:00:00");
  let streak = (weeks[thisW] || 0) >= 3 ? 1 : 0;
  for (let i = 1; i < 60; i++) { const d = new Date(thisW + "T12:00:00"); d.setDate(d.getDate() - 7 * i); if ((weeks[d.toISOString().slice(0, 10)] || 0) >= 3) streak++; else break; }
  xp += streak * 40;
  const settled = (h.units || []).filter((u) => u["공정"] === "정착 후보").length;
  const cats = (wikiIndex ? wikiIndex.cats : []).map((c) => {
    const n = c.pages.filter((p) => learnedWiki.has(p.name)).length;
    return { cat: c.cat, n, total: c.pages.length };
  });
  const wikiTotal = cats.reduce((a, c) => a + c.total, 0), wikiN = cats.reduce((a, c) => a + c.n, 0);
  const conquered = cats.filter((c) => c.total >= 3 && c.n / c.total >= 0.8).length;
  return { xp, level: levelOf(xp), totalQ, firstPass, reteach, studyDays: studyDates.length, thisWeek: weeks[thisW] || 0, streak, settled,
    units: (h.units || []).length, learnedUnits: learnedUnits.size, cats, wikiTotal, wikiN, conquered, perfect, days };
}
const BADGES = [
  ["first", "도장", "첫 걸음", "처음 공부한 날", (s) => s.studyDays >= 1],
  ["q10", "연필", "열 문제", "문항 10개 풀기", (s) => s.totalQ >= 10],
  ["q100", "공책연필", "백 문제", "문항 100개 풀기", (s) => s.totalQ >= 100],
  ["q500", "장부", "오백 문제", "문항 500개 풀기", (s) => s.totalQ >= 500],
  ["p50", "체크", "한 번에 50", "첫 답에 통과 50번", (s) => s.firstPass >= 50],
  ["p300", "체크리스트", "한 번에 300", "첫 답에 통과 300번", (s) => s.firstPass >= 300],
  ["re30", "전구", "다시 일어서기", "힌트 뒤에 맞히기 30번", (s) => s.reteach >= 30],
  ["perfect", "확성기", "무결점", "5문항 넘게 한 번도 안 틀린 날", (s) => s.perfect >= 1],
  ["set10", "상장", "정착 10", "발행글 10편 정착", (s) => s.settled >= 10],
  ["set50", "판사봉", "정착 50", "발행글 50편 정착", (s) => s.settled >= 50],
  ["w30", "지도핀여럿", "위키 30쪽", "위키 30쪽 익히기", (s) => s.wikiN >= 30],
  ["w100", "항공사진", "위키 100쪽", "위키 100쪽 익히기", (s) => s.wikiN >= 100],
  ["whalf", "도면", "위키 절반", "위키 절반 익히기", (s) => s.wikiTotal && s.wikiN * 2 >= s.wikiTotal],
  ["cat1", "그래프상승", "분야 정복", "한 분야 80% 익히기", (s) => s.conquered >= 1],
  ["cat3", "사무실빌딩", "세 분야 정복", "세 분야 80% 익히기", (s) => s.conquered >= 3],
  ["wk2", "달력", "꾸준함", "주 3일을 2주 연속", (s) => s.streak >= 2],
  ["wk4", "시계", "한 달 개근", "주 3일을 4주 연속", (s) => s.streak >= 4],
  ["d30", "모래시계", "공부한 날 30", "공부한 날 30일", (s) => s.studyDays >= 30],
];
const earned = (s) => BADGES.filter((b) => b[4](s)).map((b) => b[0]);
function storedBadges() { try { return JSON.parse(store.get("badges", "null")); } catch { return null; } }

function renderMeCard() {
  if (!pack) return;
  const s = myStats(), L = s.level;
  $("meCard").hidden = false;
  $("meLv").textContent = L.lv; $("meTitle").textContent = L.title;
  $("meBar").style.transform = `scaleX(${L.cur / L.need})`;
  $("meLine").textContent = `이번 주 ${s.thisWeek}/3일` + (s.wikiTotal ? ` · 위키 ${Math.round(s.wikiN / s.wikiTotal * 100)}%` : "") + ` · 도장 ${earned(s).length}/${BADGES.length}`;
  if (storedBadges() === null) store.set("badges", JSON.stringify(earned(s)));    // 처음엔 이미 딴 도장을 조용히 적어 둔다(축하 폭탄 막기)
}
async function openMe() {
  if (!pack) { try { await openPack(); } catch (e) { lobbyError(e.message); return; } }
  await ensureWikiIndex();
  const s = myStats(), L = s.level, box = $("meBody");
  box.innerHTML = "";
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  // 레벨
  const hero = el("div", "me-hero");
  const lv = el("div", "me-lv", String(L.lv));
  const ht = el("div", "me-ht"); ht.append(el("b", "", L.title), el("small", "", `경험치 ${L.cur} / ${L.need} · 다음 레벨까지 ${L.need - L.cur}`));
  const bar = el("div", "me-bar"); const fill = el("i"); fill.style.transform = `scaleX(${L.cur / L.need})`; bar.append(fill); ht.append(bar);
  hero.append(lv, ht); box.append(hero);
  // 숫자 셋
  const tiles = el("div", "me-tiles");
  for (const [a, b, c] of [["이번 주", `${s.thisWeek}/3일`, s.thisWeek >= 3 ? "목표 달성" : `${3 - s.thisWeek}일 남음`], ["연속", `${s.streak}주`, "주 3일 채운 주"], ["푼 문항", `${s.totalQ}`, `공부한 날 ${s.studyDays}일`]]) {
    const t = el("div"); t.append(el("small", "", a), el("b", "", b), el("span", "", c)); tiles.append(t);
  }
  box.append(tiles);
  // 위키 지식 지도
  const wm = el("section", "me-sec");
  const pct = s.wikiTotal ? Math.round(s.wikiN / s.wikiTotal * 100) : 0;
  wm.append(el("h4", "", `위키 지식 지도 · ${s.wikiN}/${s.wikiTotal}쪽 (${pct}%)`));
  wm.append(el("p", "note", "위키 공부로 통과한 쪽 + 통과한 발행글이 근거로 삼은 쪽"));
  for (const c of [...s.cats].sort((a, b) => b.n / b.total - a.n / a.total)) {
    const r = el("div", "me-row"); const nm = el("span", "nm", c.cat); const br = el("div", "me-bar sm"); const f = el("i");
    f.style.transform = `scaleX(${c.total ? c.n / c.total : 0})`; if (c.total >= 3 && c.n / c.total >= 0.8) r.classList.add("done");
    br.append(f); r.append(nm, br, el("span", "n", `${c.n}/${c.total}`)); wm.append(r);
  }
  box.append(wm);
  // 발행글
  const pu = el("section", "me-sec");
  pu.append(el("h4", "", `발행글 · 정착 ${s.settled} / 익힌 글 ${s.learnedUnits} / 전체 ${s.units}`));
  const pb = el("div", "me-bar"); const pf = el("i"); pf.style.transform = `scaleX(${s.units ? s.settled / s.units : 0})`; pb.append(pf); pu.append(pb);
  box.append(pu);
  // 도장
  const got = new Set(earned(s));
  const bd = el("section", "me-sec"); bd.append(el("h4", "", `도장 ${got.size}/${BADGES.length}`));
  const grid = el("div", "me-badges");
  for (const [id, icon, name, desc] of BADGES) {
    const g = el("div", "badge" + (got.has(id) ? "" : " locked")); g.append(iconEl(icon, 52), el("b", "", name), el("small", "", desc)); grid.append(g);
  }
  bd.append(grid); box.append(bd);
  store.set("badges", JSON.stringify([...got]));
  $("dlgMe").showModal();
}
// 공부를 마치면: +경험치 · 레벨 업 · 새 도장
async function celebrate(before) {
  await ensureWikiIndex();
  const s = myStats(), gain = s.xp - before.xp, box = $("resGain");
  const old = new Set(storedBadges() || []), now = earned(s), fresh = BADGES.filter((b) => now.includes(b[0]) && !old.has(b[0]));
  store.set("badges", JSON.stringify(now));
  box.innerHTML = "";
  const top = document.createElement("div"); top.className = "gain";
  const g = document.createElement("b"); g.textContent = `+${gain} 경험치`;
  const l = document.createElement("span"); l.textContent = s.level.lv > before.level.lv ? `🎉 레벨 업! Lv.${s.level.lv} ${s.level.title}` : `Lv.${s.level.lv} ${s.level.title} · 다음까지 ${s.level.need - s.level.cur}`;
  top.append(g, l); box.append(top);
  if (fresh.length) {
    const row = document.createElement("div"); row.className = "gain-badges";
    for (const [, icon, name] of fresh) { const d = document.createElement("div"); d.className = "badge new"; d.append(iconEl(icon, 44)); const b = document.createElement("b"); b.textContent = "새 도장 · " + name; d.append(b); row.append(d); }
    box.append(row);
  }
  box.hidden = false;
  renderMeCard();
}

// ══ 단추 ══════════════════════════════════════════════════════════════════════════
$("btnCall").addEventListener("click", () => start());
$("meCard").addEventListener("click", () => openMe());
$("btnMe").addEventListener("click", () => openMe());
$("meClose").addEventListener("click", () => $("dlgMe").close());
$("btnWiki").addEventListener("click", () => openWikiPicker());
$("btnMini").addEventListener("click", () => startMini());
$("wikiBack").addEventListener("click", () => renderWikiCats());
$("wikiGo").addEventListener("click", () => startWiki());
$("wikiClose").addEventListener("click", () => $("dlgWiki").close());
$("btnHist").addEventListener("click", async () => {
  if (!pack) { try { await openPack(); } catch (e) { lobbyError(e.message); } }
  renderHistory("days"); $("dlgHist").showModal(); syncRecords();
});
document.querySelectorAll("#histTabs button").forEach((b) => b.addEventListener("click", () => renderHistory(b.dataset.tab)));
$("histClose").addEventListener("click", () => $("dlgHist").close());
$("btnEnd").addEventListener("click", () => { running = false; stopSound(); if (vidAbort) vidAbort(); closePanel(); if (typeResolve) { const r = typeResolve; typeResolve = null; r(null); } });
const ICO_ON = '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>';
const ICO_OFF = '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l6 6M22 9l-6 6"/>';
function syncSoundBtn() { const on = soundOn(); $("btnSound").setAttribute("aria-pressed", String(on)); $("icoSound").innerHTML = on ? ICO_ON : ICO_OFF; }
$("btnSound").addEventListener("click", () => { store.set("sound", soundOn() ? "0" : "1"); syncSoundBtn(); if (!soundOn()) stopSound(); else unlockAudio(); });
syncSoundBtn();
function applyBig() { document.body.classList.toggle("big", store.get("big") === "1"); }
applyBig();
$("btnSettings").addEventListener("click", () => { $("setSound").checked = soundOn(); $("setBig").checked = store.get("big") === "1"; $("dlgSettings").showModal(); });
$("dlgSettings").addEventListener("close", () => {
  if ($("dlgSettings").returnValue !== "save") return;
  store.set("sound", $("setSound").checked ? "1" : "0"); store.set("big", $("setBig").checked ? "1" : "0"); syncSoundBtn(); applyBig();
});
$("btnTest").addEventListener("click", async () => {
  unlockAudio();
  const id = fxId("start");
  if (id) { const b = await decoded(id); if (b) return playBuffer(b, "teacher"); }
  ding();
});
$("btnCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("resCopy").value); $("btnCopy").textContent = "복사됨"; } catch { $("resCopy").select(); } });
$("btnResClose").addEventListener("click", () => $("dlgResult").close());
$("btnSend").addEventListener("click", () => { const rec = records()[0]; if (!rec) return; mailRecord(rec); renderSyncNote(rec.id); });

// 설치 주소 #k=꾸러미열쇠&m=받을메일 로 열면 저장(# 뒤는 서버로 안 감)
function takeKeys(text) {
  const m = text.match(/k=([A-Za-z0-9_-]{30,})/), mm = text.match(/[&#]m=([^&\s]+)/);
  if (m) store.set("packKey", m[1]);
  if (mm) store.set("mailTo", decodeURIComponent(mm[1]));
  return !!m;
}
takeKeys(location.hash);
$("setInstall").addEventListener("change", () => {
  if (takeKeys($("setInstall").value)) { pack = null; $("setInstall").value = ""; openPack().catch((e) => lobbyError(e.message)); }
});

// 비밀번호 숫자로 열쇠 받기 — keybox.json(꾸러미 열쇠·받을 메일을 숫자로 잠근 상자). 숫자는 창고 tools/study-voice/.pin 에만.
async function openKeybox(pin) {
  const box = await (await fetch("keybox.json?t=" + Date.now(), { cache: "no-store" })).json();
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  const k = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(box.salt), iterations: box.iter }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plain = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(box.iv) }, k, b64(box.data))));
  store.set("packKey", plain.k); if (plain.m) store.set("mailTo", plain.m);
}
async function tryPin() {
  const pin = $("pinIn").value.replace(/\D/g, "");
  if (pin.length < 4) { lobbyError("비밀번호 숫자를 눌러 주세요"); return false; }
  try { await openKeybox(pin); $("pinForm").hidden = true; $("lobbyErr").hidden = true; pack = null; $("pinIn").blur(); await openPack(); return true; }
  catch { lobbyError("숫자가 맞지 않아요 — 다시 눌러 주세요"); $("pinIn").value = ""; return false; }
}
$("pinForm").addEventListener("submit", (e) => { e.preventDefault(); tryPin(); });
let pinTimer = null;
$("pinIn").addEventListener("input", () => {        // 아이폰 숫자 자판엔 확인 키가 없다 — 다 누르면 저절로 연다
  clearTimeout(pinTimer);
  if ($("pinIn").value.replace(/\D/g, "").length >= 6) pinTimer = setTimeout(async () => {
    const pin = $("pinIn").value.replace(/\D/g, "");
    try { await openKeybox(pin); $("pinForm").hidden = true; $("lobbyErr").hidden = true; pack = null; $("pinIn").blur(); await openPack(); }
    catch { if (pin.length >= 8) lobbyError("숫자가 맞지 않아요 — 다시 눌러 주세요"); }
  }, 600);
});

// 아이폰 자판(12/5 행정사님 「아이폰에서 위에 살짝 짤리고」): 답장 칸을 누르면 사파리가 화면을 위로 밀고, 보내서 자판이 닫혀도
// 밀린 채 남는다. 자판이 떠 있는 동안은 화면을 «보이는 칸»(visualViewport)에 맞추고, 닫히면 맨 위로 되돌린다(transform만 씀).
(function pinToVisibleArea() {
  const vv = window.visualViewport, app = document.querySelector(".app");
  if (!vv || !app) return;
  const fit = () => {
    const el = document.activeElement, typing = !!el && /^(TEXTAREA|INPUT)$/.test(el.tagName);
    const kb = typing && vv.scale < 1.05 && window.innerHeight - vv.height > 80;     // 손가락으로 확대한 것은 자판으로 안 봄
    app.style.height = kb ? vv.height + "px" : "";
    app.style.bottom = kb ? "auto" : "";
    app.style.transform = kb && vv.offsetTop ? `translateY(${vv.offsetTop}px)` : "";
    if (!kb && (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop)) { window.scrollTo(0, 0); document.body.scrollTop = 0; }
    if (kb) scrollDown();
  };
  vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
  document.addEventListener("focusout", () => setTimeout(fit, 80));
})();

loadSprites(); loadIcons();
if (store.get("packKey")) openPack().catch((e) => lobbyError(e.message));
else $("pinForm").hidden = false;
addEventListener("error", (e) => lobbyError("앱 오류: " + (e.message || e.type)));
addEventListener("unhandledrejection", (e) => lobbyError("앱 오류: " + ((e.reason && e.reason.message) || e.reason)));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
syncRecords();
setTimeout(() => relayCheck(), 2500);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !running) relayCheck(); });
