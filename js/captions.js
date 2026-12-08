/* ==========================================================
   Legendas ao vivo, tradução e voz traduzida nas chamadas

   Modo AUTOMÁTICO (padrão): o meu aparelho escuta o áudio que chega de cada
   pessoa, descobre sozinho o idioma (Whisper, ver autostt.js), traduz para o
   meu idioma e, se eu quiser, lê em voz alta. Quem fala não configura nada,
   e quando alguém está no mudo não chega áudio, então nada é transcrito.

   Modo NAVEGADOR (alternativo): cada pessoa transcreve o PRÓPRIO microfone
   (reconhecimento de voz do Chrome/Edge, no idioma escolhido) e envia o texto:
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
import { listenTo, stopListening, reloadModel, MODELS, sttModel } from "./autostt.js";
import { store } from "./ui.js";

const ccEngine = {
  get value() { return store.get("papo-cc-engine", "auto"); },
  set value(v) { store.set("papo-cc-engine", v); }
};
const auto = () => ccEngine.value === "auto";
let sttState = "";          // mensagem do tradutor automático (baixando, pronto, erro)

let on = false;            // legendas visíveis
let speaking = false;      // meu microfone sendo transcrito agora
let wantSpeech = false;    // quero transcrever minha voz (pausa quando estou no mudo)
let rec = null, lastSent = 0, roomKey = "", unsubRoom = null;
let transcript = [];       // { who, text, at }
const live = new Map();    // quem -> { text, final, at }
let box = null;
const seen = new Map();     // uid -> último texto recebido (evita repetir)

/* ---------- modo automático: escuta o áudio que chega ---------- */
function remoteVoices() {
  const w = where(); if (!w) return [];
  if (w.kind === "call") {
    const c = callInfo();
    return (c?.remote?.getAudioTracks() || []).map(track => ({ track, who: c.peer.username }));
  }
  return [...document.querySelectorAll("#gcall .gt:not(.local)")].flatMap(t => {
    const who = t.querySelector(".gt-name span")?.textContent || "Alguém";
    return (t.querySelector("video")?.srcObject?.getAudioTracks() || []).map(track => ({ track, who }));
  });
}
function syncListen() {
  if (!(on && auto() && where())) { stopListening(); return; }
  listenTo(remoteVoices(), {
    onText: (who, text, lang) => receive(who, text, true, lang),
    onStatus: st => {
      if (st.kind === "loading") sttState = "Preparando o tradutor automático…";
      else if (st.kind === "progress") sttState = `Baixando o reconhecimento de voz (só na 1ª vez): ${st.pct}%`;
      else if (st.kind === "ready") sttState = "";
      else if (st.kind === "error") sttState = "O reconhecimento automático falhou neste aparelho. Tente o modo \"Navegador\" ou o modelo \"Rápido\".";
      paint();
    }
  });
}

/* ---------- voz traduzida ----------
   Quem fala é transcrito no próprio aparelho; aqui o texto é traduzido para
   o meu idioma e lido em voz alta (síntese de voz do aparelho). A voz
   original fica baixinha por trás, como num intérprete. */
let voiceOn = false;
const tts = window.speechSynthesis;
function pickVoice(code) {
  const tag = speechTag(code).toLowerCase(), all = tts?.getVoices() || [];
  return all.find(v => v.lang.toLowerCase() === tag) || all.find(v => v.lang.toLowerCase().startsWith(code)) || null;
}
function remoteMedia() {
  return [$("remote-video"), ...document.querySelectorAll("#gcall .gt:not(.me) video")].filter(m => m && m.srcObject);
}
let ttsTalking = false;
function duck() {   // abaixa a voz original enquanto a tradução está ligada
  remoteMedia().forEach(m => {
    if (isIOS) { m.muted = voiceOn && ttsTalking; return; }        // no iPhone o volume não muda por código
    if (voiceOn) { if (m.papoVol === undefined) m.papoVol = m.volume; m.volume = Math.min(m.papoVol, 0.2); }
    else if (m.papoVol !== undefined) { m.volume = m.papoVol; delete m.papoVol; }
  });
}
function say(text, code) {
  if (!tts || !text) return;
  if (tts.pending && tts.speaking) tts.cancel();      // atrasou demais: pula para a fala mais nova
  const u = new SpeechSynthesisUtterance(text);
  u.lang = speechTag(code); u.rate = 1.08;
  const v = pickVoice(code); if (v) u.voice = v;
  u.onstart = () => { ttsTalking = true; duck(); };
  u.onend = u.onerror = () => { ttsTalking = tts.speaking && tts.pending; duck(); };
  tts.speak(u);
}
function setVoice(onOff) {
  voiceOn = onOff;
  if (voiceOn) {
    if (!tts) { voiceOn = false; toast("Este navegador não sabe ler texto em voz alta."); return paint(); }
    tts.speak(new SpeechSynthesisUtterance(""));        // libera a voz no iPhone (precisa de um toque)
    if (!on) toggleCaptions();
    if (!auto()) askOthersToTranscribe();
    toast(auto()
      ? `Voz traduzida ligada: você ouve os outros em ${langName(langPrefs.target)}, seja qual for o idioma deles. Há um atraso de alguns segundos.`
      : `Voz traduzida ligada: você ouve os outros em ${langName(langPrefs.target)}. Eles precisam estar no Chrome ou Edge (computador ou Android).`, 7000);
  } else { tts?.cancel(); ttsTalking = false; }
  duck(); paint();
}
/* pede para os outros começarem a transcrever a própria voz */
function askOthersToTranscribe() {
  const w = where(); if (!w) return;
  if (w.kind === "call") sendCallData({ cc: { want: true } });
  else setDoc(doc(db, ...w.base, "calls", w.callId, "captions", state.me.uid), { name: state.me.username, want: true, at: serverTimestamp() }, { merge: true }).catch(e => console.warn("Legendas:", e));
}
function onWant(who) {
  if (on || auto()) return;
  toggleCaptions(true);
  toast(`${who} ativou a tradução da chamada: sua fala está sendo transcrita para ele(a).`, 6000);
}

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
    const eng = el("label", "cc-pick");
    const engSel = el("select", "cc-sel");
    engSel.append(new Option("Automático (detecta o idioma)", "auto"), new Option("Navegador (cada um escolhe)", "browser"));
    engSel.value = ccEngine.value; engSel.onclick = e => e.stopPropagation();
    engSel.onchange = () => {
      ccEngine.value = engSel.value;
      live.clear(); seen.clear();
      wantSpeech = !auto() && hasSpeech(); stopSpeech(true); syncSpeech(); syncListen();
      if (!auto() && voiceOn) askOthersToTranscribe();
      box.classList.toggle("cc-auto", auto()); paint();
    };
    eng.append(el("span", "", "Reconhecer"), engSel);
    const mdl = el("label", "cc-pick cc-model");
    const mdlSel = el("select", "cc-sel");
    MODELS.forEach(([id, name]) => mdlSel.append(new Option(name, id)));
    mdlSel.value = sttModel.value; mdlSel.onclick = e => e.stopPropagation();
    mdlSel.onchange = () => { sttModel.value = mdlSel.value; reloadModel(); syncListen(); };
    mdl.append(el("span", "", "Precisão"), mdlSel);
    const me = el("label", "cc-pick cc-spoken");
    me.append(el("span", "", "Eu falo"), langSelect(langPrefs.spoken, false, v => {
      langPrefs.spoken = v; syncSettings();
      if (speaking) { stopSpeech(true); syncSpeech(); }
    }));
    const dl = el("button", "link", "Baixar transcrição"); dl.type = "button"; dl.onclick = download;
    const vt = el("label", "cc-pick cc-voice");
    const chk = el("input"); chk.type = "checkbox"; chk.checked = voiceOn; chk.id = "cc-voice";
    chk.onchange = () => setVoice(chk.checked);
    vt.append(chk, el("span", "", "🔊 Ouvir traduzido"));
    vt.title = "Lê em voz alta, no idioma escolhido, o que os outros falam. A voz original fica baixinha.";
    head.append(el("b", "", "Legendas"), to, vt, eng, mdl, me, dl);
    box.classList.toggle("cc-auto", auto());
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
  const vchk = b.querySelector("#cc-voice"); if (vchk) vchk.checked = voiceOn;
  const status = b.querySelector(".cc-status");
  const muted = wantSpeech && !micOn();
  const msg = muted ? "🔇 Você está no mudo: sua voz não está sendo captada nem transcrita." : auto() ? sttState : "";
  status.textContent = msg;
  status.classList.toggle("hidden", !msg);
  const lines = b.querySelector(".cc-lines");
  lines.replaceChildren();
  if (!rows.length) lines.append(el("div", "cc-line muted", auto() ? "Aguardando alguém falar… (a sua voz não aparece aqui, só a dos outros)" : speaking ? "Fale algo… a transcrição aparece aqui." : "Aguardando alguém falar…"));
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

async function receive(who, text, final, lang, mine = false) {
  if (!on || !text) return;
  const entry = { text, final, at: Date.now(), lang };
  live.set(who, entry);
  if (final) transcript.push({ who, text, at: Date.now(), lang });
  paint();
  const needTr = final && lang !== langPrefs.target && (langPrefs.autoCaptions || (voiceOn && !mine));
  if (needTr) {
    const row = transcript[transcript.length - 1];
    try {
      const r = await translate(text, { from: lang, to: langPrefs.target });
      if (r && langPrefs.autoCaptions && live.get(who) === entry) { entry.shown = r.text; paint(); }
      if (r) row.translated = r.text;
      if (r && voiceOn && !mine) say(r.text, langPrefs.target);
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
  receive(me, text, final, lang, true);
  const w = where();
  if (!w) return;
  const payload = { t: text.slice(0, 500), final, lang };
  if (w.kind === "call") sendCallData({ cc: payload });
  else setDoc(doc(db, ...w.base, "calls", w.callId, "captions", state.me.uid), { name: me, ...payload, at: serverTimestamp() }, { merge: true }).catch(e => console.warn("Legendas:", e));
}

/* ---------- ouvir as legendas dos outros ---------- */
function watchRoom() {
  const w = where();
  const key = w?.kind === "room" ? [...w.base, w.callId].join("/") : "";
  if (key === roomKey) return;
  roomKey = key;
  unsubRoom?.(); unsubRoom = null;
  seen.clear();
  if (!key) return;
  unsubRoom = onSnapshot(collection(db, ...w.base, "calls", w.callId, "captions"), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type === "removed" || ch.doc.id === state.me.uid) return;
      const d = ch.doc.data(), at = d.at?.toMillis?.() ?? Date.now();
      if (Date.now() - at > 20000) return;                       // coisa antiga de outra ligação
      if (d.want) onWant(d.name || "Alguém");
      if (auto()) return;                                         // no automático eu mesmo transcrevo o que ouço
      const sig = (d.t || "") + "|" + !!d.final;
      if (!d.t || seen.get(ch.doc.id) === sig) return;
      seen.set(ch.doc.id, sig);
      receive(d.name || "Alguém", String(d.t).slice(0, 500), !!d.final, String(d.lang || "").slice(0, 5));
    });
  }, e => console.warn("Legendas:", e));
}

/* ---------- liga/desliga ---------- */
export const captionsOn = () => on;
export const transcriptText = () => transcript.length ? buildTranscript() : "";
export function toggleCaptions(quiet = false) {
  if (!where()) return toast("As legendas funcionam durante uma chamada.");
  on = !on;
  if (on) {
    transcript = []; live.clear();
    wantSpeech = !auto() && hasSpeech();    // no automático a minha voz não é transcrita aqui
    syncSpeech();
    syncListen();
    if (!auto() && !wantSpeech && !quiet) toast(isIOS
      ? "No iPhone você vê as legendas dos outros. Para não cortar o áudio da chamada, a sua voz não é transcrita lá."
      : window.papoDesktop
      ? "No app Desktop você vê as legendas dos outros. Para transcrever a sua voz, use o Papo no Chrome ou no Edge."
      : "Este navegador não transcreve voz. Use o Chrome ou o Edge para mandar suas legendas; as dos outros aparecem mesmo assim.", 6000);
  } else { stopSpeech(); stopListening(); if (voiceOn) setVoice(false); }
  roomKey = ""; watchRoom();
  syncButtons(); paint();
}

function buildTranscript() {
  const w = where();
  const lines = transcript.map(l => `[${hhmm(new Date(l.at))}] ${l.who}: ${l.text}${l.translated ? `\n          (${langName(langPrefs.target)}) ${l.translated}` : ""}`);
  return `Transcrição · ${w?.title || "chamada"} · ${new Date().toLocaleString("pt-BR")}\n\n${lines.join("\n")}\n`;
}
function download() {
  if (!transcript.length) return toast("A transcrição ainda está vazia.");
  const txt = buildTranscript();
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
  if (!where()) { unsubRoom?.(); unsubRoom = null; roomKey = ""; stopListening(); if (voiceOn) { voiceOn = false; tts?.cancel(); } }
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
    if (cc?.want) onWant(peer?.username || "Contato");
    if (cc && typeof cc.t === "string" && !auto()) receive(peer?.username || "Contato", cc.t.slice(0, 500), !!cc.final, String(cc.lang || "").slice(0, 5));
  });
  new MutationObserver(() => setTimeout(onCallEnded, 300)).observe($("call"), { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("papo:mic", () => syncSpeech());
  setInterval(() => { if (on) { syncSpeech(); syncListen(); } if (voiceOn) duck(); }, 1500);
  tts?.getVoices();                                     // carrega a lista de vozes cedo   // segue o mudo do rodapé e some com as falas antigas
}

export const SPEECH_LANGS = LANGS;
