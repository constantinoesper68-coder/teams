/* ==========================================================
   Gravação de chamadas COM CONSENTIMENTO
   - Quem quer gravar escolhe: áudio da chamada e/ou texto (transcrição).
   - Todos os outros recebem um pedido (Aceitar/Recusar). Só começa se
     TODOS aceitarem; se alguém recusar, nada é gravado.
   - Enquanto grava, todo mundo vê "● Gravando" na chamada.
   - Os arquivos ficam só no aparelho de quem gravou (.webm/.m4a e .txt).

   Pedido e respostas:
   - chamada 1:1: canal de dados da chamada  { cc: { rec: {...} } }
   - ligação em grupo / canal de voz / reunião:
       {base}/calls/{callId}/recording/{id}
       { by, byName, audio, text, members[], answers{uid:bool}, state, at }
   ========================================================== */
import { db } from "./firebase.js";
import { collection, doc, setDoc, updateDoc, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast } from "./utils.js";
import { state } from "./state.js";
import { callInfo, sendCallData } from "./call.js";
import { roomInfo, roomStream } from "./groupcall.js";
import { el, modal, button } from "./ui.js";
import { captionsOn, toggleCaptions, transcriptText } from "./captions.js";

let rec = null;          // minha gravação: { id, audio, text, recorder, chunks, ctx, dest, srcs, started }
let asking = null;       // meu pedido aguardando respostas
let othersRec = new Map(); // quem está gravando (id -> nome), para o aviso
let roomKey = "", unsub = null;

/* ---------- onde estou ---------- */
function where() {
  const r = roomInfo();
  if (r?.callId) return { kind: "room", base: r.base, callId: r.callId, title: r.title, root: $("gcall") };
  const c = callInfo();
  if (c?.connected) return { kind: "call", title: c.peer.username, peer: c.peer, root: $("call") };
  return null;
}
const othersInRoom = () => [...document.querySelectorAll("#gcall .gt[data-uid]:not(.local)")].map(t => t.dataset.uid).filter(u => u && u !== state.me.uid);

/* ---------- aviso "Gravando" para todos ---------- */
function paintBadge() {
  const w = where();
  document.querySelectorAll(".rec-badge").forEach(b => { if (!w || !w.root.contains(b)) b.remove(); });
  syncButtons();
  if (!w) return;
  const names = [...othersRec.values()];
  if (rec) names.unshift("você");
  let b = w.root.querySelector(".rec-badge");
  if (!names.length) { b?.remove(); return; }
  if (!b) { b = el("div", "rec-badge"); b.setAttribute("role", "status"); w.root.append(b); }
  b.textContent = `● Gravando (${names.join(", ")})`;
}

/* ---------- pedido de consentimento ---------- */
function askConsent({ byName, audio, text }, answer) {
  const what = [audio && "o áudio", text && "o texto (transcrição)"].filter(Boolean).join(" e ");
  const body = el("div", "rec-ask");
  body.append(el("p", "", `${byName} quer gravar ${what} desta chamada. A gravação fica só no aparelho dele(a).`),
    el("p", "muted", "Se você recusar, nada é gravado."));
  modal((card, close) => {
    const acts = el("div", "srv-actions");
    acts.append(button("Recusar", "link", () => { answer(false); close(); }), button("Aceitar", "primary", () => { answer(true); close(); }));
    card.append(el("h2", "", "🔴 Pedido para gravar"), body, acts);
  }, "rec-modal");
}

/* ---------- gravação de áudio: mistura minha voz + a de todos ---------- */
function localStream() { const w = where(); return w?.kind === "call" ? callInfo()?.stream : roomStream(); }
function remoteTracks() {
  const w = where(); if (!w) return [];
  if (w.kind === "call") return callInfo()?.remote?.getAudioTracks() || [];
  return [...document.querySelectorAll("#gcall .gt:not(.local) video")].flatMap(v => v.srcObject?.getAudioTracks() || []);
}
function feedRecorder() {
  if (!rec?.ctx) return;
  const tracks = [...(localStream()?.getAudioTracks() || []), ...remoteTracks()];
  for (const t of tracks) {
    if (rec.srcs.has(t.id) || t.readyState === "ended") continue;
    const s = rec.ctx.createMediaStreamSource(new MediaStream([t]));
    s.connect(rec.dest); rec.srcs.set(t.id, s);
  }
}
function startAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  rec.ctx = new Ctx(); rec.ctx.resume().catch(() => {});
  rec.dest = rec.ctx.createMediaStreamDestination(); rec.srcs = new Map();
  feedRecorder();
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => window.MediaRecorder?.isTypeSupported?.(t));
  if (!window.MediaRecorder) { toast("Este navegador não grava áudio. Só o texto será salvo."); rec.audio = false; return; }
  rec.recorder = new MediaRecorder(rec.dest.stream, type ? { mimeType: type } : undefined);
  rec.chunks = [];
  rec.recorder.ondataavailable = e => { if (e.data?.size) rec?.chunks.push(e.data); };
  rec.recorder.start(1000);
}

function save(blob, name) {
  const a = el("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

async function begin(opts) {
  rec = { id: opts.id, audio: opts.audio, text: opts.text, started: Date.now() };
  if (rec.text && !captionsOn()) toggleCaptions(true);
  if (rec.audio) startAudio();
  toast("Todos aceitaram. Gravando…", 3000);
  paintBadge();
}

export async function stopRecording(reason = "") {
  if (!rec) return;
  const r = rec; rec = null;
  const w = where();
  if (w?.kind === "call") sendCallData({ cc: { rec: { id: r.id, state: "off" } } });
  else if (w) updateDoc(doc(db, ...w.base, "calls", w.callId, "recording", r.id), { state: "off" }).catch(() => {});
  if (r.recorder && r.recorder.state !== "inactive") {
    await new Promise(res => { r.recorder.onstop = res; r.recorder.stop(); });
    const type = r.recorder.mimeType || "audio/webm";
    save(new Blob(r.chunks, { type }), `gravacao-papo-${stamp()}.${type.includes("mp4") ? "m4a" : "webm"}`);
  }
  r.srcs?.forEach(s => { try { s.disconnect(); } catch (e) { /* ok */ } });
  r.ctx?.close().catch(() => {});
  if (r.text && w) {        // se a chamada acabou, as legendas já baixam a transcrição
    const txt = transcriptText();
    if (txt) save(new Blob([txt], { type: "text/plain" }), `transcricao-papo-${stamp()}.txt`);
    else toast("A transcrição ficou vazia (ninguém falou com as legendas ligadas).");
  }
  toast(reason || "Gravação salva no seu aparelho.", 4000);
  paintBadge();
}

/* ---------- pedir para gravar ---------- */
function chooseAndAsk() {
  const w = where();
  if (!w) return toast("A gravação funciona durante uma chamada.");
  const body = el("div", "rec-choose");
  const opt = (label, checked) => { const l = el("label", "rec-opt"), i = el("input"); i.type = "checkbox"; i.checked = checked; l.append(i, el("span", "", label)); body.append(l); return i; };
  const a = opt("Áudio da chamada (a sua voz e a dos outros)", true);
  const t = opt("Texto: transcrição com tradução", true);
  body.append(el("p", "muted", "Todos na chamada vão receber um pedido e precisam aceitar. Os arquivos ficam só no seu aparelho."));
  modal((card, close) => {
    const acts = el("div", "srv-actions");
    acts.append(button("Cancelar", "link", close), button("Pedir permissão", "primary", () => {
      if (!a.checked && !t.checked) return toast("Escolha áudio, texto ou os dois.");
      close(); request({ audio: a.checked, text: t.checked });
    }));
    card.append(el("h2", "", "⏺ Gravar chamada"), body, acts);
  }, "rec-modal");
}

function request({ audio, text }) {
  const w = where(); if (!w) return;
  const id = Math.random().toString(36).slice(2, 10);
  const byName = state.me.username;
  if (w.kind === "call") {
    asking = { id, audio, text, members: [w.peer.uid], answers: {} };
    if (!sendCallData({ cc: { rec: { id, ask: true, byName, audio, text } } })) { asking = null; return toast("A chamada ainda está conectando. Tente de novo em instantes."); }
  } else {
    const members = othersInRoom();
    if (!members.length) { asking = { id, audio, text, members, answers: {} }; return settle(); }
    asking = { id, audio, text, members, answers: {} };
    setDoc(doc(db, ...w.base, "calls", w.callId, "recording", id), {
      by: state.me.uid, byName, audio, text, members, answers: {}, state: "asking", at: serverTimestamp()
    }).catch(e => { console.warn(e); asking = null; toast("Não foi possível enviar o pedido de gravação."); });
  }
  toast("Pedido enviado. A gravação começa quando todos aceitarem.", 4000);
  clearTimeout(request.timer);
  request.timer = setTimeout(() => { if (asking?.id === id) { asking = null; toast("Nem todos responderam. A gravação não foi iniciada."); cancelRoomAsk(id); } }, 60000);
}
function cancelRoomAsk(id) {
  const w = where();
  if (w?.kind === "room") updateDoc(doc(db, ...w.base, "calls", w.callId, "recording", id), { state: "off" }).catch(() => {});
}

function onAnswer(id, uid, ok) {
  if (!asking || asking.id !== id) return;
  asking.answers[uid] = ok;
  settle();
}
function settle() {
  const a = asking; if (!a) return;
  const vals = a.members.map(u => a.answers[u]);
  if (vals.some(v => v === false)) {
    asking = null; cancelRoomAsk(a.id);
    return toast("Alguém recusou. A chamada não será gravada.", 5000);
  }
  if (vals.every(v => v === true)) {
    asking = null;
    const w = where();
    if (w?.kind === "room") updateDoc(doc(db, ...w.base, "calls", w.callId, "recording", a.id), { state: "on" }).catch(() => {});
    else sendCallData({ cc: { rec: { id: a.id, state: "on", byName: state.me.username } } });
    begin(a);
  }
}

/* ---------- ouvir pedidos e avisos ---------- */
function watchRoom() {
  const w = where();
  const key = w?.kind === "room" ? [...w.base, w.callId].join("/") : "";
  if (key === roomKey) return;
  roomKey = key; unsub?.(); unsub = null; othersRec.clear();
  if (!key) return;
  const asked = new Set();
  unsub = onSnapshot(collection(db, ...w.base, "calls", w.callId, "recording"), snap => {
    snap.docChanges().forEach(ch => {
      const d = ch.doc.data(), id = ch.doc.id;
      if (d.by === state.me.uid) {
        Object.entries(d.answers || {}).forEach(([u, ok]) => onAnswer(id, u, ok));
        return;
      }
      if (d.state === "on") othersRec.set(id, d.byName || "Alguém"); else othersRec.delete(id);
      if (d.state === "asking" && (d.members || []).includes(state.me.uid) && !asked.has(id) && !(state.me.uid in (d.answers || {}))) {
        const age = Date.now() - (d.at?.toMillis?.() ?? Date.now());
        if (age > 60000) return;
        asked.add(id);
        askConsent(d, ok => updateDoc(ch.doc.ref, { ["answers." + state.me.uid]: ok }).catch(e => console.warn(e)));
      }
      if (d.state === "on" && ch.type === "added" && !(d.members || []).includes(state.me.uid))
        toast(`${d.byName || "Alguém"} está gravando esta ligação. Se não concordar, saia da ligação.`, 7000);
    });
    paintBadge();
  }, e => console.warn("Gravação:", e));
}

function onCallData(rc, peer) {
  if (!rc || typeof rc.id !== "string") return;
  const id = rc.id.slice(0, 20), name = String(rc.byName || peer?.username || "Contato").slice(0, 40);
  if (rc.ask) askConsent({ byName: name, audio: !!rc.audio, text: !!rc.text }, ok => sendCallData({ cc: { rec: { id, reply: true, ok } } }));
  else if (rc.reply) onAnswer(id, peer?.uid, !!rc.ok);
  else if (rc.state === "on") { othersRec.set(id, name); toast(`${name} começou a gravar a chamada.`, 4000); }
  else if (rc.state === "off") { othersRec.delete(id); }
  paintBadge();
}

/* ---------- botões ---------- */
function recButton(cls) {
  const b = el("button", cls + " rec-btn", "REC"); b.type = "button";
  b.title = "Gravar a chamada (com permissão de todos)"; b.setAttribute("aria-label", b.title);
  b.onclick = e => { e.stopPropagation(); rec ? stopRecording() : asking ? toast("Aguardando as respostas…") : chooseAndAsk(); };
  return b;
}
function syncButtons() {
  document.querySelectorAll(".rec-btn").forEach(b => { b.classList.toggle("on", !!rec); b.title = rec ? "Parar e salvar a gravação" : "Gravar a chamada (com permissão de todos)"; });
}
function ensureButtons() {
  const bar = document.querySelector("#gcall .gc-bar");
  if (bar && !bar.querySelector(".rec-btn")) bar.insertBefore(recButton("gc-btn"), bar.querySelector(".end"));
}

function onCallChange() {
  setTimeout(() => {
    ensureButtons(); watchRoom();
    if (!where()) { if (rec) stopRecording("Chamada encerrada. A gravação foi salva no seu aparelho."); asking = null; othersRec.clear(); }
    paintBadge();
  }, 300);
}

export function initRecording() {
  const bar = document.querySelector("#call .call-bar");
  if (bar) bar.insertBefore(recButton("round"), $("c-end"));
  document.addEventListener("groupcallchange", onCallChange);
  new MutationObserver(onCallChange).observe($("call"), { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("papo:cc", e => onCallData(e.detail.cc?.rec, e.detail.peer));
  setInterval(() => { if (rec) feedRecorder(); }, 2000);   // inclui quem entrar depois
}
