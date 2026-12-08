/* ==========================================================
   Legendas ao vivo e transcrição das chamadas (como no Teams)

   Cada pessoa transcreve o PRÓPRIO microfone (reconhecimento de voz do
   navegador) e envia o texto para os outros:
   - chamada 1:1: pelo canal de dados da chamada  { cc: {...} }
   - ligação em grupo / canal de voz / reunião:
       {base}/calls/{callId}/captions/{uid}  { name, t, final, lang, at }
   Quem recebe vê as legendas e, se quiser, já traduzidas para o seu idioma.
   A transcrição completa pode ser baixada em .txt no fim.
   ========================================================== */
import { db } from "./firebase.js";
import { collection, doc, setDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast, hhmm, isIOS } from "./utils.js";
import { state } from "./state.js";
import { callInfo, sendCallData } from "./call.js";
import { roomInfo, roomMicOn } from "./groupcall.js";
import { el } from "./ui.js";
import { translate, langPrefs, langName, speechTag, hasSpeech, LANGS } from "./lang.js";

let on = false;            // legendas visíveis
let speaking = false;      // meu microfone sendo transcrito agora
let wantSpeech = false;    // quero transcrever minha voz (pausa quando estou no mudo)
let rec = null, lastSent = 0, roomKey = "", unsubRoom = null;
let transcript = [];       // { who, text, at }
const live = new Map();    // quem -> { text, final, at }
let box = null;

/* ---------- onde estou ---------- */
function where() {
  const r = roomInfo();
  if (r?.callId) return { kind: "room", base: r.base, callId: r.callId, title: r.title, root: $("gcall") };
  const c = callInfo();
  if (c?.connected) return { kind: "call", title: c.peer.username, root: $("call") };
  return null;
}

/* ---------- microfone mudo? ---------- */
function micOn() {
  const w = where();
  if (!w) return false;
  if (w.kind === "room") return roomMicOn() !== false;
  return callInfo()?.stream?.getAudioTracks()[0]?.enabled !== false;
}

/* ---------- tela das legendas ---------- */
function langSelect(value, withNone, onchange) {
  const sel = el("select", "cc-sel");
  if (withNone) sel.append(new Option("Sem tradução", ""));
  LANGS.forEach(([code, name]) => sel.append(new Option(name, code)));
  sel.value = value;
  sel.onchange = () => onchange(sel.value);
  sel.onclick = e => e.stopPropagation();
  return sel;
}
function syncSettings() {   // mantém as Configurações iguais ao que foi escolhido na chamada
  const t = $("st-lang-target"), sp = $("st-lang-spoken"), cc = $("st-cc-translate");
  if (t) t.value = langPrefs.target;
  if (sp) sp.value = langPrefs.spoken;
  if (cc) cc.checked = langPrefs.autoCaptions;
}

function ensureBox() {
  const w = where();
  if (!w?.root) return null;
  if (!box || !w.root.contains(box)) {
    box?.remove();
    box = el("div", "cc-box"); box.id = "cc-box"; box.setAttribute("aria-live", "polite");
    const head = el("div", "cc-head");
    const to = el("label", "cc-pick");
    to.append(el("span", "", "Traduzir para"), langSelect(langPrefs.autoCaptions ? langPrefs.target : "", true, v => {
      if (v) { langPrefs.target = v; langPrefs.autoCaptions = true; } else langPrefs.autoCaptions = false;
      syncSettings(); retranslate();
    }));
    const me = el("label", "cc-pick");
    me.append(el("span", "", "Eu falo"), langSelect(langPrefs.spoken, false, v => {
      langPrefs.spoken = v; syncSettings();
      if (speaking) { stopSpeech(true); syncSpeech(); }
    }));
    const dl = el("button", "link", "Baixar transcrição"); dl.type = "button"; dl.onclick = download;
    head.append(el("b", "", "Legendas"), to, me, dl);
    box.append(head, el("div", "cc-status"), el("div", "cc-lines"));
    w.root.append(box);
  }
  return box;
}

async function paint() {
  if (!on) { box?.remove(); box = null; return; }
  const b = ensureBox(); if (!b) return;
  const now = Date.now();
  const rows = [...live.entries()].filter(([, v]) => now - v.at < 9000).sort((a, b) => a[1].at - b[1].at).slice(-3);
  const status = b.querySelector(".cc-status");
  const muted = wantSpeech && !micOn();
  status.textContent = muted ? "🔇 Você está no mudo: sua voz não está sendo captada nem transcrita." : "";
  status.classList.toggle("hidden", !muted);
  const lines = b.querySelector(".cc-lines");
  lines.replaceChildren();
  if (!rows.length) lines.append(el("div", "cc-line muted", speaking ? "Fale algo… a transcrição aparece aqui." : "Aguardando alguém falar…"));
  for (const [who, v] of rows) {
    const line = el("div", "cc-line");
    line.append(el("b", "", who + ": "), el("span", "", v.shown || v.text));
    lines.append(line);
  }
}

/* troca de idioma durante a chamada: traduz de novo o que está na tela */
function retranslate() {
  live.forEach(v => { v.shown = null; });
  paint();
  if (!langPrefs.autoCaptions) return;
  live.forEach(async (v) => {
    if (!v.final || v.lang === langPrefs.target) return;
    try { const r = await translate(v.text, { from: v.lang, to: langPrefs.target }); if (r) { v.shown = r.text; paint(); } } catch (e) { /* mantém */ }
  });
}

async function receive(who, text, final, lang) {
  if (!on || !text) return;
  const entry = { text, final, at: Date.now(), lang };
  live.set(who, entry);
  if (final) transcript.push({ who, text, at: Date.now(), lang });
  paint();
  if (langPrefs.autoCaptions && final && lang !== langPrefs.target) {
    try {
      const r = await translate(text, { from: lang, to: langPrefs.target });
      if (r && live.get(who) === entry) { entry.shown = r.text; paint(); }
      if (r) transcript[transcript.length - 1].translated = r.text;
    } catch (e) { /* mantém o original */ }
  }
}

/* ---------- meu microfone ---------- */
function startSpeech() {
  if (!hasSpeech()) return false;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  rec = new SR();
  rec.lang = speechTag(langPrefs.spoken);
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = e => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i], text = r[0].transcript.trim();
      if (!text || !micOn()) continue;   // no mudo nada é transcrito nem enviado
      if (!r.isFinal && Date.now() - lastSent < 700) continue;
      lastSent = Date.now();
      share(text, r.isFinal);
    }
  };
  rec.onerror = e => { if (e.error === "not-allowed") { toast("O navegador não deixou usar o microfone para legendas."); stopSpeech(); } };
  rec.onend = () => { if (speaking && rec && micOn()) try { rec.start(); } catch (err) { /* já iniciado */ } };
  try { rec.start(); speaking = true; } catch (e) { return false; }
  return true;
}
function stopSpeech(keepWanting = false) {
  speaking = false;
  if (!keepWanting) wantSpeech = false;
  const r = rec; rec = null;
  if (r) { r.onresult = null; r.onend = null; try { r.abort(); } catch (e) { /* ignora */ } }
}
/* liga ou pausa o reconhecimento de voz conforme o microfone da chamada */
function syncSpeech() {
  const should = on && wantSpeech && micOn();
  if (should && !speaking) { if (!startSpeech()) wantSpeech = false; }
  else if (!should && speaking) stopSpeech(true);
  if (on) paint();
}

function share(text, final) {
  const me = state.me.username, lang = langPrefs.spoken;
  receive(me, text, final, lang);
  const w = where();
  if (!w) return;
  const payload = { t: text.slice(0, 500), final, lang };
  if (w.kind === "call") sendCallData({ cc: payload });
  else setDoc(doc(db, ...w.base, "calls", w.callId, "captions", state.me.uid), { name: me, ...payload, at: serverTimestamp() }).catch(e => console.warn("Legendas:", e));
}

/* ---------- ouvir as legendas dos outros ---------- */
function watchRoom() {
  const w = where();
  const key = w?.kind === "room" ? [...w.base, w.callId].join("/") : "";
  if (key === roomKey) return;
  roomKey = key;
  unsubRoom?.(); unsubRoom = null;
  if (!key || !on) return;
  unsubRoom = onSnapshot(collection(db, ...w.base, "calls", w.callId, "captions"), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type === "removed" || ch.doc.id === state.me.uid) return;
      const d = ch.doc.data();
      receive(d.name || "Alguém", d.t, !!d.final, d.lang);
    });
  }, e => console.warn("Legendas:", e));
}

/* ---------- liga/desliga ---------- */
export function toggleCaptions() {
  if (!where()) return toast("As legendas funcionam durante uma chamada.");
  on = !on;
  if (on) {
    transcript = []; live.clear();
    wantSpeech = hasSpeech();
    syncSpeech();
    if (!wantSpeech) toast(isIOS
      ? "No iPhone você vê as legendas dos outros. Para não cortar o áudio da chamada, a sua voz não é transcrita lá."
      : window.papoDesktop
      ? "No app Desktop você vê as legendas dos outros. Para transcrever a sua voz, use o Papo no Chrome ou no Edge."
      : "Este navegador não transcreve voz. Use o Chrome ou o Edge para mandar suas legendas; as dos outros aparecem mesmo assim.", 6000);
  } else stopSpeech();
  roomKey = ""; watchRoom();
  syncButtons(); paint();
}

function download() {
  if (!transcript.length) return toast("A transcrição ainda está vazia.");
  const w = where();
  const lines = transcript.map(l => `[${hhmm(new Date(l.at))}] ${l.who}: ${l.text}${l.translated ? `\n          (${langName(langPrefs.target)}) ${l.translated}` : ""}`);
  const txt = `Transcrição · ${w?.title || "chamada"} · ${new Date().toLocaleString("pt-BR")}\n\n${lines.join("\n")}\n`;
  const a = el("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
  a.download = "transcricao-papo.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function ccButton(cls) {
  const b = el("button", cls, "CC"); b.type = "button";
  b.title = "Legendas ao vivo e tradução"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-pressed", "false");
  b.onclick = e => { e.stopPropagation(); toggleCaptions(); };
  return b;
}
function syncButtons() {
  document.querySelectorAll(".cc-btn").forEach(b => { b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
}
function ensureButtons() {
  const bar = document.querySelector("#gcall .gc-bar");
  if (bar && !bar.querySelector(".cc-btn")) bar.insertBefore(ccButton("gc-btn cc-btn"), bar.querySelector(".end"));
}

function onCallEnded() {
  if (!where() && on) {
    if (transcript.length) { toast("Chamada encerrada. A transcrição foi baixada.", 5000); download(); }
    on = false; stopSpeech(); live.clear(); roomKey = ""; unsubRoom?.(); unsubRoom = null; box?.remove(); box = null; syncButtons();
  }
}

export function initCaptions() {
  const bar = document.querySelector("#call .call-bar");
  if (bar) bar.insertBefore(ccButton("round cc-btn"), $("c-end"));
  document.addEventListener("groupcallchange", () => { ensureButtons(); watchRoom(); setTimeout(onCallEnded, 300); });
  document.addEventListener("papo:cc", e => {
    const { cc, peer } = e.detail;
    if (cc && typeof cc.t === "string") receive(peer?.username || "Contato", cc.t.slice(0, 500), !!cc.final, String(cc.lang || "").slice(0, 5));
  });
  new MutationObserver(() => setTimeout(onCallEnded, 300)).observe($("call"), { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("papo:mic", () => syncSpeech());
  setInterval(() => { if (on) syncSpeech(); }, 1500);   // segue o mudo do rodapé e some com as falas antigas
}

export const SPEECH_LANGS = LANGS;
