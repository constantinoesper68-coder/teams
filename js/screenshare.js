/* ==========================================================
   Apresentação de tela: escolha de qualidade (Auto, 480p … 1440p),
   fps, foco (texto x movimento), som do computador, troca de qualidade
   ao vivo e ferramentas para quem assiste (resolução real, tela cheia).
   Usado pela chamada 1:1 (call.js) e pela ligação em grupo (groupcall.js).
   ========================================================== */
import { el, modal, button, store } from "./ui.js";
import { toast } from "./utils.js";

export const QUALITIES = [
  { id: "auto",  label: "Auto",  sub: "o navegador decide", w: 0,    h: 0,    kbps: 0 },
  { id: "480",   label: "480p",  sub: "economiza internet", w: 854,  h: 480,  kbps: 900 },
  { id: "720",   label: "720p",  sub: "HD",                 w: 1280, h: 720,  kbps: 2500 },
  { id: "1080",  label: "1080p", sub: "Full HD",            w: 1920, h: 1080, kbps: 4500 },
  { id: "1440",  label: "1440p", sub: "2K, internet boa",   w: 2560, h: 1440, kbps: 8000 }
];
export const FPS = [15, 30, 60];

const KEY = "papo-share-quality";
export const lastChoice = () => ({ q: "1080", fps: 30, hint: "detail", audio: true, ...store.json(KEY, {}) });
const remember = c => store.setJson(KEY, c);
const preset = id => QUALITIES.find(q => q.id === id) || QUALITIES[0];

/** Restrições para getDisplayMedia / applyConstraints. */
export function videoConstraints({ q, fps }) {
  const p = preset(q), v = { frameRate: { ideal: fps, max: fps } };
  if (p.w) { v.width = { ideal: p.w, max: p.w }; v.height = { ideal: p.h, max: p.h }; }
  return v;
}

/** Ajusta o envio: taxa de bits, fps e o que priorizar quando a internet piora. */
export async function tuneSender(sender, choice) {
  if (!sender?.getParameters || !sender.track) return;
  try {
    const p = sender.getParameters();
    p.encodings = p.encodings?.length ? p.encodings : [{}];
    const kbps = preset(choice.q).kbps * (choice.fps >= 60 ? 1.5 : choice.fps <= 15 ? 0.6 : 1);
    if (kbps) p.encodings[0].maxBitrate = Math.round(kbps * 1000); else delete p.encodings[0].maxBitrate;
    p.encodings[0].maxFramerate = choice.fps;
    p.degradationPreference = choice.hint === "motion" ? "maintain-framerate" : "maintain-resolution";
    await sender.setParameters(p);
  } catch (e) { console.warn("Qualidade da tela:", e); }
}

export function applyHint(track, choice) {
  if (track && "contentHint" in track) track.contentHint = choice.hint === "motion" ? "motion" : "detail";
}

/* ---------- janela "Apresentar tela" ---------- */
function chooser(card, choice, { title, cta }, done) {
  card.classList.add("ss-card");
  const head = el("div", "ss-head");
  head.append(el("div", "ss-ico", "🖥️"), el("div", "", ""));
  head.lastChild.append(el("h2", "", title), el("p", "muted", "Escolha a qualidade. Dá para trocar durante a apresentação."));
  const grid = el("div", "ss-q");
  const paint = () => {
    grid.querySelectorAll(".ss-opt").forEach(b => b.classList.toggle("on", b.dataset.id === choice.q));
    fpsRow.querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.fps === choice.fps));
    hintRow.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.hint === choice.hint));
  };
  QUALITIES.forEach(q => {
    const b = el("button", "ss-opt"); b.type = "button"; b.dataset.id = q.id;
    b.append(el("b", "", q.label), el("small", "", q.sub));
    b.onclick = () => { choice.q = q.id; paint(); };
    grid.append(b);
  });
  const seg = (label, items) => {
    const row = el("div", "ss-seg"); row.append(el("span", "", label));
    const g = el("div", "ss-seg-g"); items.forEach(i => g.append(i)); row.append(g); return row;
  };
  const fpsRow = seg("Fluidez", FPS.map(f => { const b = el("button", "", f + " fps"); b.type = "button"; b.dataset.fps = f; b.onclick = () => { choice.fps = f; paint(); }; return b; }));
  const hintRow = seg("Otimizar para", [["detail", "📝 Texto e slides"], ["motion", "🎬 Vídeo e jogos"]].map(([h, t]) => {
    const b = el("button", "", t); b.type = "button"; b.dataset.hint = h; b.onclick = () => { choice.hint = h; paint(); }; return b;
  }));
  card.append(head, grid, fpsRow, hintRow);
  let audio = null;
  if (cta) {
    const l = el("label", "ss-audio"); audio = el("input"); audio.type = "checkbox"; audio.checked = choice.audio !== false;
    l.append(audio, el("span", "", "Compartilhar o som do computador (quando o navegador permitir)"));
    card.append(l);
  }
  const acts = el("div", "srv-actions");
  acts.append(button("Cancelar", "link", () => done(null)), button(cta || "Aplicar", "primary ss-go", () => { if (audio) choice.audio = audio.checked; done(choice); }));
  card.append(acts);
  paint();
}

/** Pergunta a qualidade antes de começar. Devolve a escolha ou null. */
export function askQuality() {
  return new Promise(res => {
    const choice = lastChoice();
    let settled = false;
    const close = modal((card, close) => {
      chooser(card, choice, { title: "Apresentar tela", cta: "Escolher tela e começar" }, c => {
        settled = true; if (c) remember(c); close(); res(c);
      });
    }, "ss-modal");
    // fechou no X ou no Esc
    const watch = setInterval(() => { if (!document.querySelector(".ss-modal")) { clearInterval(watch); if (!settled) res(null); } }, 300);
    void close;
  });
}

/** Começa a captura com a qualidade escolhida. */
export async function captureScreen(choice) {
  const ss = await navigator.mediaDevices.getDisplayMedia({ video: videoConstraints(choice), audio: !!choice.audio });
  applyHint(ss.getVideoTracks()[0], choice);
  return ss;
}

/* ---------- controle flutuante enquanto apresento ---------- */
export function presenterBar(mount, { track, senders, onStop }) {
  mount.querySelector(".ss-live")?.remove();
  const choice = lastChoice();
  const bar = el("div", "ss-live");
  const dot = el("span", "ss-dot");
  const lbl = el("span", "ss-lbl");
  const q = el("button", "ss-chip"); q.type = "button";
  const stop = el("button", "ss-stop", "Parar"); stop.type = "button";
  const paint = () => {
    const s = track()?.getSettings?.() || {};
    lbl.textContent = "Você está apresentando";
    q.textContent = `${preset(choice.q).label}${s.height ? ` · ${s.width}×${s.height}` : ""} · ${choice.fps} fps ▾`;
  };
  q.onclick = e => {
    e.stopPropagation();
    modal((card, close) => chooser(card, choice, { title: "Qualidade da apresentação" }, async c => {
      close(); if (!c) return;
      remember(c);
      const t = track();
      try { await t?.applyConstraints(videoConstraints(c)); } catch (err) { toast("Esta tela não aceita essa qualidade; usando a mais próxima."); }
      applyHint(t, c);
      await Promise.all(senders().map(s => tuneSender(s, c)));
      paint();
      toast(`Qualidade: ${preset(c.q).label} · ${c.fps} fps`, 2500);
    }), "ss-modal");
  };
  stop.onclick = e => { e.stopPropagation(); onStop(); };
  bar.append(dot, lbl, q, stop);
  mount.append(bar);
  paint();
  const timer = setInterval(() => { if (!bar.isConnected) clearInterval(timer); else paint(); }, 2000);
  return bar;
}

/* ---------- para quem assiste: resolução real e tela cheia ---------- */
export function viewerTools(video, mount) {
  if (mount.querySelector(":scope > .ss-view")) return;
  const box = el("div", "ss-view");
  const res = el("span", "ss-res");
  const full = el("button", "ss-full", "⛶"); full.type = "button"; full.title = "Tela cheia"; full.setAttribute("aria-label", "Tela cheia");
  full.onclick = e => {
    e.stopPropagation();
    if (document.fullscreenElement) return document.exitFullscreen();
    (video.requestFullscreen?.() || video.webkitEnterFullscreen?.());
  };
  box.append(res, full);
  mount.append(box);
  const paint = () => {
    if (!box.isConnected) return clearInterval(t);
    const h = video.videoHeight, w = video.videoWidth;
    const tag = h >= 1400 ? "2K" : h >= 1000 ? "1080p" : h >= 700 ? "720p" : h >= 460 ? "480p" : h ? h + "p" : "";
    res.textContent = h ? `${tag} · ${w}×${h}` : "carregando…";
  };
  const t = setInterval(paint, 1500); paint();
}
