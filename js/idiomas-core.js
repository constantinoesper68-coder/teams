/* ==========================================================
   Idiomas: motor (perfil do aluno, XP, sequência, ligas,
   revisão espaçada, traduções compartilhadas, voz).

   Firestore:
     learners/{uid}            perfil público do aluno (XP, liga, línguas)
     learners/{uid}/srs/{lang} progresso privado por língua (unidades e cartões)
     langPacks/{lang}_{unit}   frases traduzidas, compartilhadas por todos
   ========================================================== */
import { db } from "./firebase.js";
import {
  doc, getDoc, setDoc, updateDoc, collection, query, orderBy, limit, getDocs, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { state } from "./state.js";
import { store, isoDay } from "./ui.js";
import { translate } from "./lang.js";
import { UNITS, ALL_ITEMS, unitById, worldTag, LEAGUES, MEDALS } from "./idiomas-data.js";

/* ---------- datas ---------- */
export const today = () => isoDay(new Date());
export const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
const dayFromIso = s => { const [y, m, d] = s.split("-").map(Number); return dayNum(new Date(y, m - 1, d)); };
export function weekId(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const wd = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - wd);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return t.getUTCFullYear() + "W" + String(Math.ceil(((t - y0) / 86400000 + 1) / 7)).padStart(2, "0");
}
export const leagueKey = (wk, lg) => `${wk}_L${lg}`;
// segundos até o fim da semana (domingo 23:59 local)
export function weekEndsIn() {
  const n = new Date(), end = new Date(n);
  end.setDate(n.getDate() + (7 - (n.getDay() || 7)));
  end.setHours(23, 59, 59, 0);
  return Math.max(0, (end - n) / 1000);
}

/* ---------- perfil do aluno ---------- */
const BLANK = () => ({
  native: "pt", learning: [], course: null, xp: 0, weekXp: 0, week: weekId(), lw: {}, league: 0,
  streak: 0, best: 0, goalDay: null, day: today(), dayXp: 0, goal: 20, sparks: 10, shields: 0,
  lessons: 0, perfect: 0, spoken: 0, heard: 0, bestCombo: 0, partners: 0, duelsWon: 0, invited: 0, fixes: 0,
  boostUntil: 0, quests: null, medals: [], hist: {}
});
let P = null;                 // perfil carregado
const listeners = new Set();
export const profile = () => P;
export const onProfile = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(P); } catch (e) { console.warn(e); } });
const localKey = () => "papo-lx-" + (state.me?.uid || "anon");

export async function loadProfile() {
  P = { ...BLANK(), ...store.json(localKey(), {}) };
  try {
    const snap = await getDoc(doc(db, "learners", state.me.uid));
    if (snap.exists()) {
      const r = snap.data();
      // fica com o que tiver mais XP (outro aparelho pode ter avançado)
      if ((r.xp || 0) >= (P.xp || 0)) P = { ...BLANK(), ...r };
    }
  } catch (e) { console.warn("Idiomas: perfil offline", e); }
  P.name = state.me.username;
  await rollDay();
  await rollWeek();
  emit();
  return P;
}

let saveTimer = null;
export function saveProfile(now = false) {
  if (!P || !state.me) return;
  store.setJson(localKey(), P);
  clearTimeout(saveTimer);
  const job = () => {
    const { hist, ...pub } = P;
    // histórico de 14 dias, para o gráfico de atividade
    const h = Object.fromEntries(Object.entries(hist || {}).sort().slice(-14));
    return setDoc(doc(db, "learners", state.me.uid), { ...pub, hist: h, name: state.me.username, updatedAt: serverTimestamp() })
      .catch(e => console.warn("Idiomas: não salvou", e));
  };
  if (now) return job();
  saveTimer = setTimeout(job, 1500);
}

/* ---------- sequência de dias ---------- */
async function rollDay() {
  const t = today();
  if (P.day !== t) { P.day = t; P.dayXp = 0; }
  if (!P.goalDay || !P.streak) return;
  const gap = dayNum() - dayFromIso(P.goalDay);
  if (gap <= 1) return;
  const missed = gap - 1;
  if (P.shields >= missed) {
    P.shields -= missed;
    P.goalDay = isoDay(new Date(Date.now() - 86400000));   // os escudos cobriram os dias perdidos
    P.shieldUsed = missed;
  } else {
    P.lostStreak = P.streak;
    P.streak = 0;
  }
}

/* ---------- ligas semanais ---------- */
async function rollWeek() {
  const wk = weekId();
  if (P.week === wk) return;
  const old = P.week, lg = P.league || 0, oldXp = P.weekXp || 0;
  let move = 0, rank = null;
  if (oldXp > 0) {
    try {
      const key = "lw." + leagueKey(old, lg);
      const snap = await getDocs(query(collection(db, "learners"), orderBy(key, "desc"), limit(60)));
      const ids = snap.docs.map(d => d.id);
      rank = ids.indexOf(state.me.uid) + 1 || null;
      const n = ids.length;
      if (rank && rank <= Math.max(3, Math.ceil(n * 0.3))) move = 1;
      else if (rank && n >= 10 && rank > n - 3) move = -1;
    } catch (e) { console.warn("Idiomas: liga", e); if (oldXp >= 150) move = 1; }
  }
  P.league = Math.max(0, Math.min(LEAGUES.length - 1, lg + move));
  P.lastWeek = { week: old, xp: oldXp, rank, move, from: lg };
  P.week = wk; P.weekXp = 0; P.lw = {};
  saveProfile();
}

/* ---------- XP, faíscas e missões ---------- */
export const boostOn = () => (P?.boostUntil || 0) > Date.now();
/** Soma XP. Devolve { gained, goalHit, streak } */
export function addXp(n) {
  const gained = boostOn() ? n * 2 : n;
  const before = P.dayXp;
  P.xp += gained; P.weekXp += gained; P.dayXp += gained;
  P.lw = { [leagueKey(P.week, P.league)]: P.weekXp };
  P.hist = { ...(P.hist || {}), [today()]: (P.hist?.[today()] || 0) + gained };
  let goalHit = false;
  if (before < P.goal && P.dayXp >= P.goal && P.goalDay !== today()) {
    const yest = isoDay(new Date(Date.now() - 86400000));
    P.streak = P.goalDay === yest ? P.streak + 1 : 1;
    P.best = Math.max(P.best || 0, P.streak);
    P.goalDay = today();
    P.sparks += 2;
    goalHit = true;
  }
  quest("xp", gained);
  saveProfile();
  emit();
  return { gained, goalHit, streak: P.streak };
}
export function addSparks(n) { P.sparks = Math.max(0, (P.sparks || 0) + n); saveProfile(); emit(); }
export function bumpStat(k, n = 1) { P[k] = (P[k] || 0) + n; saveProfile(); emit(); }
export function setStat(k, v) { P[k] = v; saveProfile(); emit(); }

export function buy(item) {
  const price = { shield: 20, boost: 30 }[item];
  if ((P.sparks || 0) < price) return false;
  if (item === "shield") { if (P.shields >= 2) return false; P.shields++; }
  if (item === "boost") P.boostUntil = Math.max(Date.now(), P.boostUntil || 0) + 15 * 60000;
  P.sparks -= price; saveProfile(); emit();
  return true;
}

const QUEST_POOL = [
  { id: "xp", goal: 30, text: "Ganhe 30 XP" },
  { id: "lesson", goal: 2, text: "Termine 2 lições" },
  { id: "speak", goal: 5, text: "Acerte 5 exercícios de fala" },
  { id: "listen", goal: 5, text: "Acerte 5 exercícios de escuta" },
  { id: "review", goal: 1, text: "Faça uma revisão" },
  { id: "combo", goal: 8, text: "Acerte 8 seguidas" },
  { id: "chat", goal: 1, text: "Mande a frase do dia para um amigo no chat" },
  { id: "perfect", goal: 1, text: "Faça uma lição sem erros" },
  { id: "duel", goal: 1, text: "Desafie um amigo" }
];
export function quests() {
  if (!P.quests || P.quests.day !== today()) {
    // 3 missões por dia, sempre as mesmas para todo mundo no mesmo dia
    const seed = dayNum(), pool = [...QUEST_POOL], pick = [];
    let s = seed;
    while (pick.length < 3) { s = (s * 9301 + 49297) % 233280; pick.push(pool.splice(s % pool.length, 1)[0]); }
    if (!pick.some(q => q.id === "chat" || q.id === "duel")) pick[2] = QUEST_POOL.find(q => q.id === (seed % 2 ? "chat" : "duel"));
    P.quests = { day: today(), list: pick.map(q => ({ ...q, cur: 0, done: false })), chest: false };
  }
  return P.quests;
}
export function quest(id, n = 1, max = false) {
  const q = quests();
  let changed = false;
  q.list.forEach(it => {
    if (it.id !== id || it.done) return;
    it.cur = max ? Math.max(it.cur, n) : it.cur + n;
    if (it.cur >= it.goal) { it.cur = it.goal; it.done = true; P.sparks += 5; changed = true; }
  });
  if (changed) document.dispatchEvent(new CustomEvent("lx-quest"));
}
export function openChest() {
  const q = quests();
  if (q.chest || !q.list.every(i => i.done)) return 0;
  q.chest = true;
  const prize = 10 + (dayNum() % 3) * 5;
  P.sparks += prize; saveProfile(); emit();
  return prize;
}

/* ---------- medalhas ---------- */
export function medalState() {
  return MEDALS.map(m => { const [cur, goal] = m.check(P); return { ...m, cur: Math.min(cur, goal), goal, done: cur >= goal }; });
}
/** Medalhas ganhas agora (ainda não comemoradas). */
export function newMedals() {
  const got = medalState().filter(m => m.done && !(P.medals || []).includes(m.id));
  if (got.length) { P.medals = [...(P.medals || []), ...got.map(m => m.id)]; P.sparks += 5 * got.length; saveProfile(); }
  return got;
}

/* ---------- cursos ---------- */
export function addCourse(lang) {
  if (!P.learning.includes(lang)) P.learning = [...P.learning, lang];
  P.course = lang;
  saveProfile(); emit();
}
export function setNative(lang) { P.native = lang; saveProfile(); emit(); }

/* ---------- progresso por língua (privado) ---------- */
const prog = new Map();   // lang -> { units: {u01: coroas}, cards: {id: [caixa, dia]}, placed }
export async function progress(lang) {
  if (prog.has(lang)) return prog.get(lang);
  let p = store.json(localKey() + "-" + lang, null);
  try {
    const snap = await getDoc(doc(db, "learners", state.me.uid, "srs", lang));
    if (snap.exists() && (!p || (snap.data().n || 0) >= (p.n || 0))) p = snap.data();
  } catch (e) { /* offline */ }
  p = { units: {}, cards: {}, placed: false, n: 0, ...(p || {}) };
  prog.set(lang, p);
  return p;
}
let progTimer = null;
export function saveProgress(lang) {
  const p = prog.get(lang);
  if (!p) return;
  p.n = (p.n || 0) + 1;
  store.setJson(localKey() + "-" + lang, p);
  clearTimeout(progTimer);
  progTimer = setTimeout(() => setDoc(doc(db, "learners", state.me.uid, "srs", lang), p).catch(e => console.warn(e)), 1500);
}
export const clearProgressCache = () => { prog.clear(); P = null; };

/* ---------- revisão espaçada (caixas de Leitner) ---------- */
const GAPS = [0, 1, 2, 4, 7, 15, 30, 60, 120];
export function grade(p, id, ok) {
  const [box] = p.cards[id] || [0];
  const nb = ok ? Math.min(GAPS.length - 1, box + 1) : Math.max(0, box - 2);
  p.cards[id] = [nb, dayNum() + (ok ? GAPS[nb] : 0)];
}
export const strength = (p, id) => (p.cards[id]?.[0] || 0);
export const dueItems = p => Object.entries(p.cards).filter(([, [, due]]) => due <= dayNum()).map(([id]) => id);
export function unitStrength(p, unit) {
  const u = unitById(unit);
  const s = u.items.reduce((a, i) => a + Math.min(4, strength(p, i.id)), 0);
  return s / (u.items.length * 4);
}
export function unlocked(p, idx) {
  if (idx === 0) return true;
  return (p.units[UNITS[idx - 1].id] || 0) >= 1 || (p.units[UNITS[idx].id] || 0) >= 1;
}

/* ---------- frases na língua (traduções compartilhadas) ---------- */
const packs = new Map();
const mtCode = c => (c === "zh" ? "zh-CN" : c);

/** Texto de cada item da unidade na língua pedida: { itemId: texto } */
export async function pack(lang, unit, only = null) {
  const u = unitById(unit);
  if (lang === "en" || lang === "pt") return Object.fromEntries(u.items.map(i => [i.id, i[lang]]));
  const key = lang + "_" + unit;
  if (packs.has(key)) return packs.get(key);
  let items = store.json("papo-lxp-" + key, null) || {};
  let remote = null;
  try {
    const snap = await getDoc(doc(db, "langPacks", key));
    if (snap.exists()) { remote = snap.data(); items = { ...items, ...remote.items }; }
  } catch (e) { /* offline */ }
  const missing = u.items.filter(i => !items[i.id] && (!only || only.includes(i.id)));
  if (missing.length) {
    let fails = 0;
    const run = async it => {
      try {
        const r = await Promise.race([
          translate(it.en, { from: "en", to: mtCode(lang) }),
          new Promise((_, rej) => setTimeout(() => rej(new Error("demorou")), 12000))
        ]);
        items[it.id] = (r?.text || it.en).trim();
      } catch (e) { fails++; }
    };
    for (let i = 0; i < missing.length; i += 3) await Promise.all(missing.slice(i, i + 3).map(run));
    if (fails === missing.length) throw new Error("tradutor indisponível");
    const fresh = Object.fromEntries(missing.filter(i => items[i.id]).map(i => [i.id, items[i.id]]));
    if (Object.keys(fresh).length) {
      // só acrescenta frases novas; frases já salvas só nativos mudam
      const ref = doc(db, "langPacks", key);
      (remote ? updateDoc(ref, Object.fromEntries(Object.entries(fresh).map(([k, v]) => ["items." + k, v])))
              : setDoc(ref, { lang, unit, items: fresh, by: state.me.uid, createdAt: serverTimestamp() })
      ).catch(e => console.warn("Idiomas: pacote não salvo", e));
    }
  }
  store.setJson("papo-lxp-" + key, items);
  if (u.items.every(i => items[i.id])) packs.set(key, items);
  return items;
}

/** Correção feita por um falante nativo. */
export async function fixPhrase(lang, itemId, text) {
  const [unit] = itemId.split("_");
  const key = lang + "_" + unit;
  await updateDoc(doc(db, "langPacks", key), { ["items." + itemId]: text, fixedBy: state.me.uid, fixedAt: serverTimestamp() });
  const items = packs.get(key) || {};
  items[itemId] = text;
  packs.set(key, items);
  store.setJson("papo-lxp-" + key, items);
  bumpStat("fixes");
}

/** Item com texto na língua alvo e sentido na língua nativa. */
export async function cardsFor(lang, unit) {
  const P0 = profile();
  const [t, m] = await Promise.all([pack(lang, unit), pack(P0.native === "en" ? "en" : P0.native || "pt", unit)]);
  return unitById(unit).items.map(i => ({ ...i, target: t[i.id] || i.en, meaning: m[i.id] || i.pt, lang }));
}

/* ---------- voz: ouvir e falar ---------- */
let voices = [];
const loadVoices = () => { voices = speechSynthesis?.getVoices?.() || []; };
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
export function voiceFor(lang) {
  if (!voices.length) loadVoices();
  const tag = worldTag(lang).toLowerCase(), base = lang.toLowerCase();
  return voices.find(v => v.lang.toLowerCase().replace("_", "-") === tag)
    || voices.find(v => v.lang.toLowerCase().startsWith(base + "-") || v.lang.toLowerCase() === base) || null;
}
export const canHear = lang => "speechSynthesis" in window && !!voiceFor(lang);
export function say(text, lang, slow = false) {
  if (!("speechSynthesis" in window)) return Promise.resolve();
  speechSynthesis.cancel();
  return new Promise(res => {
    const u = new SpeechSynthesisUtterance(text);
    const v = voiceFor(lang);
    if (v) u.voice = v;
    u.lang = v?.lang || worldTag(lang);
    u.rate = slow ? 0.6 : 0.92;
    u.onend = u.onerror = () => res();
    speechSynthesis.speak(u);
    setTimeout(res, 8000);
  });
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const inCall = () => !document.getElementById("voice-panel")?.classList.contains("hidden");
export const canSpeak = () => !!SR && !window.papoDesktop && !inCall() && store.get("papo-lx-mic", "1") === "1";
/** Escuta uma frase. Devolve as alternativas reconhecidas. */
export function listen(lang, ms = 7000) {
  return new Promise((res, rej) => {
    const r = new SR();
    r.lang = worldTag(lang); r.interimResults = false; r.maxAlternatives = 5; r.continuous = false;
    let out = [];
    r.onresult = e => { out = [...e.results[0]].map(a => a.transcript); };
    r.onerror = e => rej(e.error || "erro");
    r.onend = () => res(out);
    try { r.start(); } catch (e) { rej(e); }
    setTimeout(() => { try { r.stop(); } catch (e) { /* já parou */ } }, ms);
  });
}

/* ---------- comparar respostas ---------- */
export const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[.,!?¿¡;:'"“”‘’«»。、！？，．・\-–—()]/g, " ").replace(/\s+/g, " ").trim();
export function similarity(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}
/** Quebra uma frase em palavras (funciona com japonês, chinês, tailandês...). */
export function words(text, lang) {
  try {
    const seg = new Intl.Segmenter(lang, { granularity: "word" });
    const w = [...seg.segment(text)].filter(s => s.isWordLike).map(s => s.segment);
    if (w.length) return w;
  } catch (e) { /* navegador antigo */ }
  return text.split(/\s+/).map(w => w.replace(/[.,!?¿¡;:]/g, "")).filter(Boolean);
}
export const noSpaces = lang => ["ja", "zh", "th", "lo", "km", "my"].includes(lang);
export const latin = text => /^[\p{Script=Latin}\d\s\p{P}]+$/u.test(text);

/* ---------- utilidades ---------- */
export function shuffle(a, seed = null) {
  a = [...a];
  let s = seed ?? Math.floor(Math.random() * 1e9);
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = (seed === null ? Math.floor(Math.random() * (i + 1)) : s % (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export { UNITS, ALL_ITEMS };
