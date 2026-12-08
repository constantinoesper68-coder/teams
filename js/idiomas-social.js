/* ==========================================================
   Idiomas: a parte social (o que faz o app crescer).
   - Ligas semanais e ranking de amigos
   - Parceiros de troca: nativos da língua que eu aprendo
   - Desafios entre amigos (avisados no chat e na Atividade)
   - Convite com prêmio, cartão de progresso e frase do dia
   - Grupos de estudo (viram servidores do Papo)

   Firestore:
     langChallenges/{id}  { from, fromName, to, toName, lang, unit, seed, scores{uid:{c,t}}, createdAt }
     referrals/{uid}      { by, name, createdAt }    quem entrou pelo convite de quem
     studyGroups/{id}     { lang, name, about, serverId, inviteCode, owner, ownerName, createdAt }
   ========================================================== */
import { db } from "./firebase.js";
import {
  doc, getDoc, setDoc, updateDoc, collection, query, where, orderBy, limit, getDocs, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { state } from "./state.js";
import { store, el } from "./ui.js";
import { toast } from "./utils.js";
import { friendList } from "./friends.js";
import { sendTextTo } from "./chat.js";
import { pushActivity } from "./inbox.js";
import { createServerFrom, joinServerByCode, myServers, showServer } from "./servers.js";
import { profile, leagueKey, addSparks, bumpStat, setStat, quest, dayNum } from "./idiomas-core.js";
import { worldName, LEAGUES, UNITS, langHue } from "./idiomas-data.js";

export const appLink = (params = "") => location.origin + location.pathname + (params ? "?" + params : "");
export const inviteLink = () => appLink("aprender=" + state.me.uid);

/* ---------- ranking ---------- */
export async function leagueBoard() {
  const P = profile();
  const key = "lw." + leagueKey(P.week, P.league);
  const snap = await getDocs(query(collection(db, "learners"), orderBy(key, "desc"), limit(30)));
  const rows = snap.docs.map(d => ({ uid: d.id, ...d.data(), wxp: d.data().lw?.[leagueKey(P.week, P.league)] || 0 }));
  if (!rows.some(r => r.uid === state.me.uid) && P.weekXp > 0) rows.push({ uid: state.me.uid, name: state.me.username, ...P, wxp: P.weekXp });
  return rows.sort((a, b) => b.wxp - a.wxp);
}
export async function friendsBoard() {
  const P = profile();
  const list = await Promise.all(friendList().map(f => getDoc(doc(db, "learners", f.uid)).then(s => s.exists() ? { uid: f.uid, ...s.data() } : null).catch(() => null)));
  const rows = list.filter(Boolean).map(r => ({ ...r, wxp: r.week === P.week ? r.weekXp || 0 : 0 }));
  rows.push({ uid: state.me.uid, name: state.me.username, ...P, wxp: P.weekXp });
  return rows.sort((a, b) => b.wxp - a.wxp);
}

/* ---------- parceiros de troca ---------- */
export async function partners(lang) {
  const P = profile();
  const snap = await getDocs(query(collection(db, "learners"), where("native", "==", lang), limit(60)));
  const friends = new Set(friendList().map(f => f.uid));
  return snap.docs.filter(d => d.id !== state.me.uid).map(d => {
    const r = d.data();
    return { uid: d.id, ...r, friend: friends.has(d.id), mutual: (r.learning || []).includes(P.native), seen: r.updatedAt?.toMillis?.() || 0 };
  }).sort((a, b) => (b.mutual - a.mutual) || (b.friend - a.friend) || (b.seen - a.seen));
}
// quem aprende a minha língua (eu posso ajudar)
export async function learnersOf(lang) {
  const snap = await getDocs(query(collection(db, "learners"), where("course", "==", lang), limit(40)));
  return snap.docs.filter(d => d.id !== state.me.uid).map(d => ({ uid: d.id, ...d.data() }));
}

/* ---------- desafios ---------- */
export async function sendChallenge(friend, lang, unit) {
  const ref = doc(collection(db, "langChallenges"));
  const seed = Math.floor(Math.random() * 1e6);
  await setDoc(ref, {
    from: state.me.uid, fromName: state.me.username, to: friend.uid, toName: friend.username,
    lang, unit, seed, scores: {}, createdAt: serverTimestamp()
  });
  const u = UNITS.find(x => x.id === unit);
  const text = `⚔️ Te desafiei em ${worldName(lang)} (${u.icon} ${u.title})! Quem acerta mais? Abra Idiomas › Desafios no Papo: ${appLink("desafio=" + ref.id)}`;
  await sendTextTo(friend.uid, text).catch(e => console.warn("Desafio: chat", e));
  pushActivity([friend.uid], { kind: "duel", text: `desafiou você em ${worldName(lang)}`, link: { type: "idiomas", tab: "duels", id: ref.id } }).catch(() => {});
  quest("duel");
  return ref.id;
}
export async function myChallenges() {
  const me = state.me.uid, col = collection(db, "langChallenges");
  const [a, b] = await Promise.all([
    getDocs(query(col, where("to", "==", me), limit(40))),
    getDocs(query(col, where("from", "==", me), limit(40)))
  ]);
  const all = [...a.docs, ...b.docs].map(d => ({ id: d.id, ...d.data() }));
  all.sort((x, y) => (y.createdAt?.toMillis?.() || 0) - (x.createdAt?.toMillis?.() || 0));
  countWins(all);
  return all;
}
export const getChallenge = id => getDoc(doc(db, "langChallenges", id)).then(s => s.exists() ? { id: s.id, ...s.data() } : null).catch(() => null);
export const saveScore = (id, c, t) => updateDoc(doc(db, "langChallenges", id), { ["scores." + state.me.uid]: { c, t } });
export function duelWinner(ch) {
  const a = ch.scores?.[ch.from], b = ch.scores?.[ch.to];
  if (!a || !b) return null;
  const sa = a.c * 1000 - a.t, sb = b.c * 1000 - b.t;
  return sa === sb ? "tie" : sa > sb ? ch.from : ch.to;
}
function countWins(all) {
  const P = profile();
  const counted = new Set(P.duelsCounted || []);
  let add = 0;
  all.forEach(ch => { if (duelWinner(ch) === state.me.uid && !counted.has(ch.id)) { counted.add(ch.id); add++; } });
  if (add) { P.duelsCounted = [...counted].slice(-200); setStat("duelsWon", (P.duelsWon || 0) + add); addSparks(3 * add); }
}

/* ---------- convite com prêmio ---------- */
const REF_KEY = "papo-lx-ref";
export function captureParams() {
  const q = new URLSearchParams(location.search);
  if (q.get("aprender")) store.set(REF_KEY, q.get("aprender"));
  if (q.get("desafio")) store.set("papo-lx-duel", q.get("desafio"));
}
export async function settleReferrals() {
  const P = profile();
  // 1) entrei pelo convite de alguém: os dois ganham
  const ref = store.get(REF_KEY);
  if (ref && ref !== state.me.uid && !P.ref && (P.lessons || 0) < 3) {
    try {
      await setDoc(doc(db, "referrals", state.me.uid), { by: ref, name: state.me.username, createdAt: serverTimestamp() });
      P.ref = ref; addSparks(20);
      toast("🎁 Você entrou pelo convite de um amigo: +20 ⚡ faíscas!");
    } catch (e) { console.warn("Convite", e); }
    store.set(REF_KEY, "");
  }
  // 2) quantas pessoas entraram pelo meu convite
  try {
    const snap = await getDocs(query(collection(db, "referrals"), where("by", "==", state.me.uid), limit(500)));
    const n = snap.size, paid = P.invitedPaid || 0;
    if (n > paid) {
      P.invitedPaid = n; setStat("invited", n); addSparks(20 * (n - paid));
      toast(`🎁 ${n - paid} amigo(s) entrou(aram) pelo seu convite: +${20 * (n - paid)} ⚡`);
    }
  } catch (e) { console.warn("Convites", e); }
}
export const pendingDuel = () => { const d = store.get("papo-lx-duel"); if (d) store.set("papo-lx-duel", ""); return d; };

/* ---------- frase do dia ---------- */
export function phraseOfDay(cards) {
  if (!cards.length) return null;
  return cards[(dayNum() * 7) % cards.length];
}
export async function sendPhrase(friend, card, lang) {
  const text = `🌍 Frase do dia em ${worldName(lang)}: “${card.target}” = ${card.meaning}\nAprenda comigo no Papo: ${inviteLink()}`;
  await sendTextTo(friend.uid, text);
  quest("chat");
}

/* ---------- grupos de estudo ---------- */
export async function studyGroups(lang) {
  const snap = await getDocs(query(collection(db, "studyGroups"), where("lang", "==", lang), limit(40)));
  const mine = new Set(myServers().map(s => s.id));
  return snap.docs.map(d => ({ id: d.id, ...d.data(), joined: mine.has(d.data().serverId) }));
}
export async function createStudyGroup(lang, name, about) {
  const tpl = { text: ["boas-vindas", "frase-do-dia", "duvidas", "pratica-escrita"], voice: ["Conversação", "Clube de pronúncia"] };
  const { id, code } = await createServerFrom(name, tpl);
  await setDoc(doc(collection(db, "studyGroups")), {
    lang, name, about: about || "", serverId: id, inviteCode: code, owner: state.me.uid, ownerName: state.me.username, createdAt: serverTimestamp()
  });
  return id;
}
export async function joinStudyGroup(g) {
  if (g.joined) return showServer(g.serverId);
  await joinServerByCode(g.serverId, g.inviteCode);
}

/* ---------- cartão de progresso ---------- */
export async function progressCard() {
  const P = profile(), lang = P.course;
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  await document.fonts?.ready;
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, "transparent"); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
  glow(180, 160, 520, "rgba(120,86,255,.45)"); glow(950, 420, 480, "rgba(249,24,128,.32)"); glow(560, 1250, 600, "rgba(29,155,240,.35)");
  const grad = g.createLinearGradient(0, 0, W, 0);
  ["#1d9bf0", "#7856ff", "#f91880", "#ff7a00", "#ffd400"].forEach((col, i) => grad.addColorStop(i / 4, col));
  g.fillStyle = grad; g.fillRect(0, 0, W, 14);
  g.fillStyle = "#e7e9ea"; g.font = "800 64px Unbounded, sans-serif"; g.fillText("Papo", 80, 140);
  g.fillStyle = "#71767b"; g.font = "500 36px Figtree, sans-serif"; g.fillText("Idiomas", 300, 140);
  g.fillStyle = "#fff"; g.font = "700 58px Figtree, sans-serif";
  g.fillText("Estou aprendendo", 80, 300);
  g.fillStyle = `hsl(${langHue(lang || "en")} 90% 65%)`; g.font = "800 96px Unbounded, sans-serif";
  g.fillText(worldName(lang || "en"), 80, 420);
  const lg = LEAGUES[P.league || 0];
  const tiles = [["🔥", P.streak || 0, "dias seguidos"], ["⚡", P.xp || 0, "XP no total"], [lg.icon, lg.name, "liga atual"], ["🏅", (P.medals || []).length, "medalhas"]];
  tiles.forEach(([ico, v, label], i) => {
    const x = 80 + (i % 2) * 470, y = 520 + Math.floor(i / 2) * 260;
    g.fillStyle = "#16181c"; g.strokeStyle = "#2f3336"; g.lineWidth = 3;
    g.beginPath(); g.roundRect(x, y, 440, 220, 36); g.fill(); g.stroke();
    g.font = "64px sans-serif"; g.fillText(ico, x + 36, y + 96);
    g.fillStyle = "#fff"; g.font = "800 64px Unbounded, sans-serif"; g.fillText(String(v), x + 130, y + 100);
    g.fillStyle = "#71767b"; g.font = "500 34px Figtree, sans-serif"; g.fillText(label, x + 36, y + 170);
  });
  g.fillStyle = "#e7e9ea"; g.font = "700 44px Figtree, sans-serif";
  g.fillText("Aprenda comigo e ganhe ⚡20 faíscas:", 80, 1150);
  g.fillStyle = "#1d9bf0"; g.font = "600 34px Figtree, sans-serif";
  g.fillText(inviteLink().replace(/^https?:\/\//, ""), 80, 1210);
  return new Promise(res => c.toBlob(res, "image/png"));
}
export async function shareProgress() {
  const blob = await progressCard();
  const file = new File([blob], "meu-progresso-papo.png", { type: "image/png" });
  const text = `Estou aprendendo ${worldName(profile().course)} no Papo 🔥 Vem comigo: ${inviteLink()}`;
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); bumpStat("shares"); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  const a = el("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  try { await navigator.clipboard.writeText(text); toast("Imagem baixada e texto com o link copiado."); } catch (e) { toast("Imagem baixada."); }
  bumpStat("shares");
}
