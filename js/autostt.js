/* ==========================================================
   Escuta automática: transcreve o áudio QUE CHEGA dos outros, no meu
   aparelho, detectando sozinho o idioma de cada pessoa.
   Quem fala não precisa configurar nada nem usar um navegador específico.

   áudio remoto -> WebAudio (16 kHz) -> corta em frases pelo silêncio
               -> Whisper no worker -> { quem, texto, idioma }
   ========================================================== */
import { store } from "./ui.js";

export const MODELS = [
  ["onnx-community/whisper-tiny", "Rápido (75 MB)"],
  ["onnx-community/whisper-base", "Equilibrado (145 MB)"],
  ["onnx-community/whisper-small", "Mais preciso (480 MB, computador)"]
];
export const sttModel = {
  get value() { return store.get("papo-stt-model", "onnx-community/whisper-base"); },
  set value(v) { store.set("papo-stt-model", v); }
};

const RATE = 16000;
const START_RMS = 0.015, KEEP_RMS = 0.008;      // volume que conta como fala
const SILENCE_MS = 650, MAX_MS = 8000, MIN_MS = 450;

let worker = null, ready = false, nextId = 1, busy = 0;
const queue = [];
const caps = new Map();          // MediaStreamTrack.id -> captura
let onText = () => {}, onStatus = () => {};

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./stt-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") onStatus({ kind: "progress", pct: Math.round(data.loaded / data.total * 100), file: data.file });
    else if (data.type === "ready") { ready = true; onStatus({ kind: "ready", device: data.device }); }
    else if (data.type === "text") { busy--; pump(); if (data.text) onText(data.who, data.text, data.lang); }
    else if (data.type === "error") { if (data.id) { busy--; pump(); } console.warn("Whisper:", data.message); onStatus({ kind: "error", message: data.message }); }
  };
  worker.onerror = e => { onStatus({ kind: "error", message: e.message || "não carregou" }); };
  worker.postMessage({ type: "load", model: sttModel.value });
  onStatus({ kind: "loading" });
  return worker;
}

function pump() {
  if (busy > 0 || !queue.length) return;
  // se acumulou demais, fica só com as falas mais recentes (para não atrasar)
  while (queue.length > 3) queue.shift();
  const job = queue.shift();
  busy++;
  getWorker().postMessage({ type: "run", id: nextId++, who: job.who, audio: job.audio, model: sttModel.value }, [job.audio.buffer]);
}

/* ---------- captura de uma pessoa ---------- */
function startCapture(track, who) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(new MediaStream([track]));
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain(); mute.gain.value = 0;       // só para o processador rodar, sem tocar nada
  src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  const ratio = ctx.sampleRate / RATE;
  let parts = [], len = 0, speech = false, quietMs = 0;
  const flush = () => {
    const ms = len / RATE * 1000;
    if (speech && ms >= MIN_MS) {
      const audio = new Float32Array(len); let o = 0;
      for (const p of parts) { audio.set(p, o); o += p.length; }
      queue.push({ who: cap.who, audio }); pump();
    }
    parts = []; len = 0; speech = false; quietMs = 0;
  };
  proc.onaudioprocess = e => {
    const input = e.inputBuffer.getChannelData(0);
    // reduz para 16 kHz (média simples)
    const n = Math.floor(input.length / ratio), out = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio), b = Math.min(input.length, Math.floor((i + 1) * ratio));
      let s = 0; for (let j = a; j < b; j++) s += input[j];
      out[i] = s / Math.max(1, b - a); sum += out[i] * out[i];
    }
    const rms = Math.sqrt(sum / Math.max(1, n)), frameMs = n / RATE * 1000;
    if (!speech) {
      if (rms > START_RMS) { speech = true; }
      else { parts = [out]; len = n; return; }               // guarda um pedacinho antes da fala
    }
    parts.push(out); len += n;
    quietMs = rms < KEEP_RMS ? quietMs + frameMs : 0;
    if (quietMs >= SILENCE_MS || len / RATE * 1000 >= MAX_MS) flush();
  };
  const cap = { who, track, stop() { proc.onaudioprocess = null; try { src.disconnect(); proc.disconnect(); mute.disconnect(); } catch (e) { /* ok */ } ctx.close().catch(() => {}); } };
  track.addEventListener("ended", () => { cap.stop(); caps.delete(track.id); });
  return cap;
}

/** Liga a escuta automática para estas pessoas: [{ track, who }]. */
export function listenTo(list, handlers) {
  if (handlers) { onText = handlers.onText || onText; onStatus = handlers.onStatus || onStatus; }
  getWorker();
  const keep = new Set();
  for (const { track, who } of list) {
    if (!track || track.readyState === "ended") continue;
    keep.add(track.id);
    const c = caps.get(track.id);
    if (c) c.who = who;
    else caps.set(track.id, startCapture(track, who));
  }
  for (const [id, c] of caps) if (!keep.has(id)) { c.stop(); caps.delete(id); }
}

export function stopListening() {
  for (const c of caps.values()) c.stop();
  caps.clear(); queue.length = 0;
}

export function reloadModel() {
  stopListening();
  worker?.terminate(); worker = null; ready = false; busy = 0;
}

export const sttReady = () => ready;
