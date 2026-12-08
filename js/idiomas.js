/* ==========================================================
   Idiomas: a seção de aprender línguas do Papo.
   Trilha, revisão, prática, ligas, parceiros nativos,
   desafios, grupos de estudo e conquistas.
   ========================================================== */
import { $, toast, avatar } from "./utils.js";
import { state } from "./state.js";
import { showView } from "./nav.js";
import { sfx } from "./sound.js";
import { burst } from "./fx.js";
import { el, button, modal, field, input, focusMain, store } from "./ui.js";
import { friendList, sendRequest, requestWith } from "./friends.js";
import { openChat } from "./chat.js";
import { startCall } from "./call.js";
import { WORLD, worldName, world, langHue, UNITS, LEAGUES, unitById, ALL_ITEMS } from "./idiomas-data.js";
import {
  loadProfile, profile, onProfile, addXp, addSparks, bumpStat, setStat, quest, quests, openChest, newMedals, medalState,
  addCourse, setNative, progress, saveProgress, grade, strength, dueItems, unitStrength, unlocked, pack, cardsFor,
  fixPhrase, canHear, canSpeak, say, buy, boostOn, weekEndsIn, clearProgressCache, shuffle, dayNum
} from "./idiomas-core.js";
import { buildLesson, play, summary } from "./idiomas-lesson.js";
import {
  leagueBoard, friendsBoard, partners, learnersOf, sendChallenge, myChallenges, getChallenge, saveScore, duelWinner,
  captureParams, settleReferrals, pendingDuel, phraseOfDay, sendPhrase, studyGroups, createStudyGroup, joinStudyGroup,
  shareProgress, inviteLink
} from "./idiomas-social.js";

const TABS = [
  ["path", "Trilha", "🧭"], ["review", "Revisar", "🔁"], ["practice", "Praticar", "🎧"], ["league", "Ligas", "🏆"],
  ["partners", "Parceiros", "🤝"], ["duels", "Desafios", "⚔️"], ["groups", "Grupos", "👥"], ["me", "Conquistas", "🏅"]
];
let tab = store.get("papo-lx-tab") || "path";
let ready = null;      // Promise do perfil carregado
let boardMode = "league";

/* ---------- abrir a seção ---------- */
export async function openIdiomas(t) {
  if (t) { tab = t; store.set("papo-lx-tab", t); }
  showView("idiomas");
  focusMain();
  const root = $("view-idiomas");
  if (!profile()) { root.replaceChildren(el("div", "lx-loading", "Carregando seus idiomas…")); await (ready ||= loadProfile()); }
  render();
}

function render() {
  const P = profile(), root = $("view-idiomas");
  root.replaceChildren();
  if (!P.course) return onboarding(root);
  root.append(header(P));
  const nav = el("nav", "lx-tabs");
  nav.setAttribute("role", "tablist");
  TABS.forEach(([id, label, ico]) => {
    const b = button("", "lx-tab" + (tab === id ? " on" : ""), () => { tab = id; store.set("papo-lx-tab", id); sfx("nav"); render(); });
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(tab === id));
    b.append(el("span", "", ico), el("b", "", label));
    if (id === "review") { const n = dueCount(); if (n) b.append(el("i", "lx-dot", String(n))); }
    nav.append(b);
  });
  const body = el("div", "lx-body");
  body.id = "lx-body";
  root.append(nav, body);
  ({ path, review, practice, league, partners: partnersTab, duels, groups, me }[tab] || path)(body, P);
}
let dueCache = 0;
const dueCount = () => dueCache;
async function refreshDue() {
  const P = profile();
  if (!P?.course) return;
  const p = await progress(P.course);
  dueCache = dueItems(p).length;
  const b = $("rail-idiomas")?.querySelector(".badge");
  if (b) { const need = P.dayXp < P.goal; b.classList.toggle("hidden", !need && !dueCache); b.textContent = dueCache ? String(Math.min(99, dueCache)) : ""; }
}

/* ---------- cabeçalho ---------- */
function header(P) {
  const h = el("header", "head lx-head");
  h.append(backBtn());
  const course = button("", "lx-course", () => coursePicker());
  course.style.setProperty("--h", langHue(P.course));
  course.append(el("span", "lx-code", P.course.toUpperCase()), el("b", "", worldName(P.course)), el("small", "", "▾"));
  const chips = el("div", "lx-chips");
  const chip = (ico, v, title, cls, fn) => { const c = button("", "lx-chip " + cls, fn); c.title = title; c.append(el("span", "", ico), el("b", "", String(v))); chips.append(c); return c; };
  chip("🔥", P.streak, `Sequência: ${P.streak} dia(s). Recorde: ${P.best || 0}.${P.shields ? ` Escudos: ${P.shields}.` : ""}`, P.goalDay === profileToday() ? "lit" : "", () => { tab = "me"; render(); });
  chip("⚡", P.sparks, "Faíscas: use na loja", "spark", () => { tab = "me"; render(); });
  const lg = LEAGUES[P.league || 0];
  chip(lg.icon, P.weekXp + " XP", "Liga " + lg.name + " (XP da semana)", "league", () => { tab = "league"; render(); });
  // anel da meta do dia
  const pct = Math.min(1, P.dayXp / P.goal);
  const ring = button("", "lx-ring", () => goalPicker());
  ring.title = `Meta do dia: ${P.dayXp}/${P.goal} XP`;
  ring.style.setProperty("--p", pct);
  ring.append(el("b", "", pct >= 1 ? "✓" : String(P.dayXp)));
  chips.append(ring);
  if (boostOn()) chips.append(el("span", "lx-chip boost", "XP x2"));
  h.append(course, chips);
  return h;
}
const profileToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function goalPicker() {
  modal((card, close) => {
    card.append(el("h2", "", "Meta diária"), el("p", "srv-sub", "Quanto você quer praticar por dia? Bater a meta mantém a sequência 🔥."));
    const P = profile();
    [[10, "Leve", "uns 3 min"], [20, "Normal", "uns 7 min"], [35, "Puxado", "uns 12 min"], [50, "Intenso", "uns 20 min"]].forEach(([v, n, t]) => {
      const b = button("", "lx-goal" + (P.goal === v ? " on" : ""), () => { setStat("goal", v); close(); render(); });
      b.append(el("b", "", n), el("span", "", `${v} XP por dia · ${t}`));
      card.append(b);
    });
  });
}

/* ---------- primeira vez: escolher línguas ---------- */
const backBtn = () => { const b = el("button", "back", "Voltar"); b.type = "button"; b.onclick = () => $("app").classList.remove("chatting"); return b; };
function onboarding(root, adding = false) {
  const P = profile();
  const head = el("header", "head lx-head");
  const t = el("span", "head-title"); t.append(el("b", "", "🌍 Idiomas"));
  head.append(backBtn(), t);
  if (adding) head.append(button("Cancelar", "lx-ghost", () => render()));
  root.append(head);
  const wrap = el("div", "lx-onb");
  wrap.append(el("div", "lx-onb-ico", "🌍"), el("h1", "", adding ? "Nova língua" : "Aprenda qualquer língua do planeta"),
    el("p", "", "Lições de 3 minutos, voz, desafios com amigos e conversa com nativos de verdade. Escolha uma para começar."));
  if (!adding) {
    const nat = el("select", "lx-select");
    WORLD.forEach(([c, n]) => { const o = el("option", "", n); o.value = c; nat.append(o); });
    nat.value = P.native || "pt";
    nat.onchange = () => setNative(nat.value);
    wrap.append(field("Minha língua (nativa)", nat));
  }
  const search = input("search", "", { placeholder: "Procurar língua… (ex.: japonês, suaíli, grego)" });
  search.className = "lx-search";
  const grid = el("div", "lx-langs");
  const fill = () => {
    const q = search.value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    grid.replaceChildren();
    WORLD.filter(([c, n, , nn]) => c !== P.native && (!q || (n + " " + nn + " " + c).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)))
      .forEach(([c, n, , nn]) => {
        const b = button("", "lx-lang" + (P.learning.includes(c) ? " has" : ""), () => startCourse(c));
        b.style.setProperty("--h", langHue(c));
        b.append(el("span", "lx-code", c.toUpperCase()), el("b", "", n), el("small", "", nn));
        if (!canHear(c)) b.title = "Sem voz neste aparelho: as lições funcionam, mas sem áudio.";
        grid.append(b);
      });
  };
  search.oninput = fill; fill();
  wrap.append(search, grid);
  root.append(wrap);
}
function coursePicker() {
  const P = profile();
  modal((card, close) => {
    card.classList.add("lx-modal");
    card.append(el("h2", "", "Minhas línguas"));
    P.learning.forEach(c => {
      const b = button("", "lx-goal" + (c === P.course ? " on" : ""), () => { addCourse(c); close(); refreshDue(); render(); });
      b.append(el("b", "", worldName(c)), el("span", "", world(c)?.[3] || ""));
      card.append(b);
    });
    card.append(button("＋ Aprender outra língua", "primary", () => { close(); const r = $("view-idiomas"); r.replaceChildren(); onboarding(r, true); }));
  });
}
async function startCourse(lang) {
  const P = profile();
  const isNew = !P.learning.includes(lang);
  addCourse(lang);
  sfx("success");
  if (isNew) {
    modal((card, close) => {
      card.classList.add("lx-modal", "center");
      card.append(el("div", "lx-onb-ico", "🧭"), el("h2", "", `Você já sabe um pouco de ${worldName(lang)}?`),
        el("p", "srv-sub", "Faça o teste de nível (2 minutos) e pule o que já sabe."));
      const acts = el("div", "srv-actions");
      acts.append(button("Começar do zero", "link", () => { close(); tab = "path"; render(); }),
        button("Fazer o teste", "primary", () => { close(); placement(lang); }));
      card.append(acts);
    });
  }
  tab = "path";
  render();
  refreshDue();
}

/* ---------- trilha ---------- */
async function path(body, P) {
  const lang = P.course, p = await progress(lang);
  const grid = el("div", "lx-grid");
  const trail = el("div", "lx-trail");
  UNITS.forEach((u, i) => {
    const open = unlocked(p, i), crowns = p.units[u.id] || 0, st = unitStrength(p, u.id);
    const node = button("", "lx-node" + (open ? "" : " locked") + (crowns >= 3 ? " gold" : crowns ? " done" : ""), () => unitSheet(u, i, open, crowns));
    node.style.setProperty("--x", [0, 1, 2, 1, 0, -1, -2, -1][i % 8]);
    node.style.setProperty("--s", st);
    node.append(el("span", "lx-node-ico", open ? u.icon : "🔒"));
    const cap = el("span", "lx-node-cap");
    cap.append(el("b", "", u.title), el("small", "", "★".repeat(crowns) + "☆".repeat(3 - crowns)));
    node.append(cap);
    if (i > 0 && UNITS[i - 1].level !== u.level) trail.append(el("div", "lx-level", `Nível ${u.level}`));
    trail.append(node);
  });
  grid.append(trail);
  const side = el("div", "lx-side");
  side.append(questsCard(P));
  grid.append(side);
  body.append(grid);
  // frase do dia
  const unitsOpen = UNITS.filter((u, i) => unlocked(p, i)).slice(0, 6);
  const day = el("div", "lx-card lx-phrase");
  day.append(el("h3", "", "🌅 Frase do dia"));
  side.append(day, inviteCard());
  requestAnimationFrame(() => body.querySelector(".lx-node:not(.done):not(.gold)")?.scrollIntoView({ block: "center", behavior: "smooth" }));
  try {
    const u = unitsOpen[dayNum() % unitsOpen.length];
    const cards = await cardsFor(lang, u.id);
    const c = phraseOfDay(cards);
    const t = el("div", "lx-phrase-t");
    const s = button("🔊", "lx-speaker", () => say(c.target, lang));
    t.append(s, el("b", "", c.target));
    day.append(t, el("p", "", c.meaning));
    day.append(button("Mandar para um amigo 💬", "lx-ghost", () => pickFriend("Mandar a frase do dia para…", f => sendPhrase(f, c, lang).then(() => toast("Enviada para " + f.username + "!")))));
  } catch (e) { day.append(el("p", "lx-muted", "Sem conexão com o tradutor agora.")); }
}

function unitSheet(u, i, open, crowns) {
  const P = profile();
  modal((card, close) => {
    card.classList.add("lx-modal", "center");
    card.append(el("div", "lx-onb-ico", u.icon), el("h2", "", u.title), el("p", "srv-sub", `Nível ${u.level} · ${u.items.length} frases · ${"★".repeat(crowns)}${"☆".repeat(3 - crowns)}`));
    const acts = el("div", "lx-sheet-acts");
    if (open) {
      acts.append(button(crowns >= 3 ? "Praticar de novo" : crowns ? "Próxima lição" : "Começar", "primary", () => { close(); runLesson(u.id); }));
      acts.append(button("Ver as frases", "lx-ghost", () => { close(); phraseList(u); }));
      acts.append(button("⚔️ Desafiar um amigo", "lx-ghost", () => { close(); challengePick(u.id); }));
    } else {
      card.append(el("p", "lx-muted", "Termine a unidade anterior ou faça o teste para pular até aqui."));
      acts.append(button("Testar e pular", "primary", () => { close(); skipTest(u, i); }));
    }
    card.append(acts);
  });
}

async function phraseList(u) {
  const P = profile(), lang = P.course;
  let cards;
  try { cards = await cardsFor(lang, u.id); } catch (e) { return toast("O tradutor gratuito não respondeu. Tente de novo em instantes."); }
  const native = P.native === lang;
  modal((card) => {
    card.classList.add("lx-modal");
    card.append(el("h2", "", `${u.icon} ${u.title}`));
    if (!["en", "pt"].includes(lang)) card.append(el("p", "lx-muted", native
      ? "Você é nativo: toque em ✏️ para corrigir uma tradução para todo mundo."
      : "Traduções automáticas revisadas por nativos da comunidade."));
    const list = el("div", "lx-phrases");
    cards.forEach(c => {
      const row = el("div", "lx-prow");
      row.append(button("🔊", "lx-speaker", () => say(c.target, lang)));
      const txt = el("div", ""); txt.append(el("b", "", c.target), el("small", "", c.meaning));
      row.append(txt);
      if (native && !["en", "pt"].includes(lang)) row.append(button("✏️", "lx-ghost", () => fixDialog(c)));
      list.append(row);
    });
    card.append(list);
  });
}
function fixDialog(c) {
  modal((card, close) => {
    card.append(el("h2", "", "Corrigir tradução"), el("p", "srv-sub", `“${c.meaning}” (${c.en})`));
    const inp = input("text", c.target, { maxLength: 200 });
    card.append(field("Como um nativo diria", inp));
    const acts = el("div", "srv-actions");
    acts.append(button("Salvar para todos", "primary", async b => {
      b.disabled = true;
      try { await fixPhrase(c.lang, c.id, inp.value.trim()); toast("Obrigado! Correção salva. +2 ⚡"); addSparks(2); close(); }
      catch (e) { console.warn(e); toast("Não foi possível salvar. Só quem marcou esta como língua nativa pode corrigir."); b.disabled = false; }
    }));
    card.append(acts);
  });
}

/* ---------- lição ---------- */
async function loadCards(lang, unit) {
  toast("Preparando a lição…", 1500);
  try { return await cardsFor(lang, unit); }
  catch (e) { console.warn(e); toast("O tradutor gratuito não respondeu (pode ter atingido o limite do dia). Tente mais tarde ou escolha inglês/português."); return null; }
}
function answerHook(p, tally) {
  return (ex, ok, streak) => {
    if (ex.card) grade(p, ex.card.id, ok);
    if (!ok) return;
    tally.xp += 1 + Math.floor(streak / 5);
    if (ex.type === "speak") { bumpStat("spoken"); quest("speak"); }
    if (ex.type === "listen") { bumpStat("heard"); quest("listen"); }
    quest("combo", streak, true);
  };
}
async function finishRun(res, tally, { lang, unitId = null, title = "", mode = "lesson" }) {
  const P = profile();
  if (!res.done && res.results.length < 3) return render();
  let bonus = res.done ? 10 : 0;
  const perfect = res.done && res.results.length > 0 && res.results.every(r => r.ok);
  if (perfect) { bonus += 5; bumpStat("perfect"); quest("perfect"); }
  if (res.done) { bumpStat("lessons"); quest("lesson"); addSparks(perfect ? 3 : 1); }
  if (mode === "review" && res.done) quest("review");
  if (res.combo > (P.bestCombo || 0)) setStat("bestCombo", res.combo);
  const p = await progress(lang);
  if (unitId && res.done) p.units[unitId] = Math.min(3, (p.units[unitId] || 0) + 1);
  saveProgress(lang);
  const out = addXp(tally.xp + bonus);
  const medals = newMedals();
  medals.forEach(() => burst("🏅"));
  refreshDue();
  await summary({
    title, xp: out.gained, correct: res.correct, total: res.total, combo: res.combo, seconds: res.seconds,
    streak: out.streak, goalHit: out.goalHit, medals,
    extra: [
      unitId ? ["⚔️ Desafiar amigo", () => challengePick(unitId)] : null,
      ["📤 Compartilhar", () => shareProgress()]
    ].filter(Boolean)
  });
  render();
}
async function runLesson(unitId) {
  const P = profile(), lang = P.course;
  const [cards, p] = await Promise.all([loadCards(lang, unitId), progress(lang)]);
  if (!cards) return;
  const tally = { xp: 0 };
  const ex = buildLesson(cards, { level: p.units[unitId] || 0, strengthOf: id => strength(p, id) });
  const res = await play(ex, { title: unitById(unitId).title, lang, allCards: cards, onAnswer: answerHook(p, tally) });
  await finishRun(res, tally, { lang, unitId });
}

/* ---------- teste de nível e pular unidade ---------- */
async function placement(lang) {
  toast("Montando o teste…", 2500);
  const P = profile(), p = await progress(lang);
  const picks = UNITS.map(u => u.items[(dayNum() + u.items.length) % u.items.length]);
  try {
    await Promise.all(UNITS.map((u, i) => pack(lang, u.id, [picks[i].id]).then(t => { picks[i] = { ...picks[i], target: t[picks[i].id] || picks[i].en, lang }; })));
  } catch (e) { return toast("O tradutor gratuito não respondeu. Tente de novo mais tarde."); }
  const mean = i => (P.native === "en" ? i.en : i.pt);
  const all = ALL_ITEMS.map(i => ({ ...i, meaning: mean(i), target: i.en, lang }));
  const cards = picks.map(i => ({ ...i, meaning: mean(i) }));
  const ex = cards.map(c => ({ type: "mcMeaning", card: c }));
  const res = await play(ex, {
    title: "Teste de nível", lang, allCards: all, retryWrong: false,
    stopWhen: r => r.length >= 2 && !r[r.length - 1].ok && !r[r.length - 2].ok
  });
  // passa as unidades até o primeiro par de erros
  let lvl = 0;
  for (let i = 0; i < res.results.length; i++) { if (res.results[i].ok || res.results[i + 1]?.ok) lvl = i + 1; else break; }
  lvl = Math.max(0, Math.min(UNITS.length, lvl - 1));
  for (let i = 0; i < lvl; i++) {
    p.units[UNITS[i].id] = Math.max(1, p.units[UNITS[i].id] || 0);
    UNITS[i].items.forEach(it => { if (!p.cards[it.id]) p.cards[it.id] = [2, dayNum() + 2]; });
  }
  p.placed = true;
  saveProgress(lang);
  addXp(5 + lvl * 2);
  toast(lvl ? `🧭 Você começa na unidade ${lvl + 1}: ${UNITS[Math.min(lvl, UNITS.length - 1)].title}!` : "🧭 Vamos começar do começo. Bora!", 6000);
  render();
}
async function skipTest(u, idx) {
  const P = profile(), lang = P.course;
  const cards = await loadCards(lang, u.id);
  if (!cards) return;
  const ex = shuffle(cards).slice(0, 8).map((c, i) => ({ type: i % 3 === 2 ? "build" : i % 2 ? "mcTarget" : "mcMeaning", card: c }));
  const res = await play(ex, { title: "Testar e pular", lang, allCards: cards, retryWrong: false, stopWhen: r => r.filter(x => !x.ok).length > 2 });
  if (res.done && res.results.filter(r => !r.ok).length <= 2) {
    const p = await progress(lang);
    for (let i = 0; i <= idx; i++) p.units[UNITS[i].id] = Math.max(1, p.units[UNITS[i].id] || 0);
    saveProgress(lang); addXp(10); sfx("success"); burst("🚀");
    toast(`🚀 Pulou para ${u.title}!`);
  } else if (res.results.length) toast("Quase! Treine um pouco mais e tente de novo.");
  render();
}

/* ---------- revisar ---------- */
async function review(body, P) {
  const lang = P.course, p = await progress(lang);
  const due = dueItems(p), known = Object.keys(p.cards).length;
  const box = el("div", "lx-hero");
  box.append(el("div", "lx-hero-ico", "🔁"));
  box.append(el("h2", "", due.length ? `${due.length} frase${due.length > 1 ? "s" : ""} para revisar` : "Tudo revisado por hoje!"));
  box.append(el("p", "", "A revisão espaçada traz cada frase de volta pouco antes de você esquecer. Cada acerto empurra a próxima revisão para mais longe."));
  const go = button(due.length ? "Revisar agora" : "Treinar pontos fracos", "primary", () => runReview(due.length ? due : weakest(p)));
  go.disabled = !known;
  box.append(go);
  body.append(box);
  // força da memória
  const meter = el("div", "lx-card");
  meter.append(el("h3", "", `🧠 Memória: ${known} frases aprendidas`));
  const bars = el("div", "lx-boxes");
  const counts = [0, 0, 0, 0, 0];
  Object.values(p.cards).forEach(([b]) => counts[Math.min(4, b === 0 ? 0 : Math.ceil(b / 2))]++);
  ["Nova", "Fraca", "Ok", "Boa", "Fixada"].forEach((l, i) => {
    const b = el("div", "lx-boxcol");
    const h = el("i"); h.style.height = (known ? Math.max(4, (counts[i] / known) * 100) : 4) + "%";
    b.append(h, el("b", "", String(counts[i])), el("small", "", l));
    bars.append(b);
  });
  meter.append(bars);
  body.append(meter);
}
const weakest = p => Object.entries(p.cards).sort((a, b) => a[1][0] - b[1][0]).slice(0, 10).map(([id]) => id);
async function runReview(ids) {
  const P = profile(), lang = P.course, p = await progress(lang);
  const units = [...new Set(ids.map(id => id.split("_")[0]))];
  let all = [];
  try { all = (await Promise.all(units.map(u => cardsFor(lang, u)))).flat(); } catch (e) { return toast("O tradutor gratuito não respondeu agora."); }
  const pick = shuffle(all.filter(c => ids.includes(c.id))).slice(0, 12);
  const tally = { xp: 0 };
  const ex = buildLesson(pick, { level: 2, strengthOf: id => Math.max(1, strength(p, id)), count: Math.min(12, pick.length + 3) }).filter(e => e.type !== "match" || pick.length >= 4);
  const res = await play(ex, { title: "Revisão", lang, allCards: all, onAnswer: answerHook(p, tally) });
  await finishRun(res, tally, { lang, title: "Revisão feita!", mode: "review" });
}

/* ---------- praticar ---------- */
async function practice(body, P) {
  const lang = P.course, p = await progress(lang);
  const open = UNITS.filter((u, i) => unlocked(p, i)).map(u => u.id);
  const grid = el("div", "lx-modes");
  const mode = (ico, name, desc, fn, disabled = "") => {
    const b = button("", "lx-mode", fn);
    b.append(el("span", "lx-mode-ico", ico), el("b", "", name), el("small", "", disabled || desc));
    if (disabled) b.disabled = true;
    grid.append(b);
  };
  mode("🎧", "Ouvido afiado", "Só exercícios de escuta.", () => drill(open, "listen"), canHear(lang) ? "" : "Sem voz para esta língua neste aparelho.");
  mode("🎙️", "Fala livre", "Leia em voz alta e veja sua pronúncia.", () => drill(open, "speak"), canSpeak() ? "" : "O reconhecimento de voz não está disponível aqui (use o Chrome ou o Safari, fora de chamadas).");
  mode("⚡", "Relâmpago", "Ligue o máximo de pares em 60 segundos.", () => lightning(open));
  mode("🧩", "Montar frases", "Só exercícios de montar a frase.", () => drill(open, "build"));
  mode("🤝", "Conversar com nativos", "Ache um parceiro e pratique no chat ou numa chamada.", () => { tab = "partners"; render(); });
  mode("🎲", "Lição surpresa", "Uma unidade aleatória que você já abriu.", () => runLesson(open[Math.floor(Math.random() * open.length)]));
  body.append(grid);
  // loja
  body.append(shopCard(P));
}
async function drill(units, type) {
  const P = profile(), lang = P.course, p = await progress(lang);
  let all = [];
  try { all = (await Promise.all(units.slice(-4).map(u => cardsFor(lang, u)))).flat(); } catch (e) { return toast("O tradutor gratuito não respondeu agora."); }
  const tally = { xp: 0 };
  const ex = shuffle(all).slice(0, 8).map(c => ({ type, card: c }));
  const res = await play(ex, { title: "Treino", lang, allCards: all, onAnswer: answerHook(p, tally) });
  await finishRun(res, tally, { lang, title: "Treino concluído!" });
}
async function lightning(units) {
  const P = profile(), lang = P.course;
  let all = [];
  try { all = (await Promise.all(units.slice(-5).map(u => cardsFor(lang, u)))).flat(); } catch (e) { return toast("O tradutor gratuito não respondeu agora."); }
  const rounds = Array.from({ length: 12 }, () => ({ type: "match", cards: shuffle(all).slice(0, 5) }));
  const tally = { xp: 0 };
  const t0 = Date.now();
  const res = await play(rounds, { title: "Relâmpago", lang, allCards: all, retryWrong: false, stopWhen: () => Date.now() - t0 > 60000,
    onAnswer: (e, ok, s) => { if (ok) tally.xp += 3; quest("combo", s, true); } });
  const best = +store.get("papo-lx-light-" + lang, "0"), got = res.correct;
  if (got > best) { store.set("papo-lx-light-" + lang, String(got)); toast(`⚡ Novo recorde: ${got} rodadas!`); }
  await finishRun({ ...res, done: true }, tally, { lang, title: `Relâmpago: ${got} rodada(s)` });
}

function shopCard(P) {
  const c = el("div", "lx-card lx-shop");
  c.append(el("h3", "", `🛒 Loja · você tem ⚡ ${P.sparks}`));
  const item = (ico, name, desc, price, key) => {
    const r = el("div", "lx-shop-row");
    const t = el("div"); t.append(el("b", "", `${ico} ${name}`), el("small", "", desc));
    r.append(t, button(`⚡ ${price}`, "lx-buy", () => {
      if (buy(key)) { sfx("success"); toast(`${ico} ${name} ativado!`); render(); }
      else toast(key === "shield" && P.shields >= 2 ? "Você já tem o máximo de 2 escudos." : "Faíscas insuficientes. Complete missões e lições para ganhar mais.");
    }));
    c.append(r);
  };
  item("🛡️", `Escudo de sequência (${P.shields}/2)`, "Protege sua sequência se você perder um dia.", 20, "shield");
  item("🚀", "XP em dobro por 15 min", boostOn() ? "Ativo agora! Comprar soma mais 15 min." : "Todo XP vale dobrado.", 30, "boost");
  return c;
}

/* ---------- ligas ---------- */
async function league(body, P) {
  const lg = LEAGUES[P.league || 0];
  const top = el("div", "lx-league-top");
  const lad = el("div", "lx-ladder");
  LEAGUES.forEach(l => { const s = el("span", "lx-rung" + (l.id === lg.id ? " on" : l.id < lg.id ? " past" : ""), l.icon); s.title = l.name; s.style.setProperty("--c", l.color); lad.append(s); });
  const secs = weekEndsIn(), d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600);
  top.append(lad, el("h2", "", `Liga ${lg.name}`), el("p", "", `Termina em ${d ? d + "d " : ""}${h}h. Os primeiros sobem de liga; os últimos descem.`));
  if (P.lastWeek?.week && P.lastWeekSeen !== P.lastWeek.week) {
    const m = P.lastWeek.move;
    top.append(el("div", "lx-banner " + (m > 0 ? "up" : m < 0 ? "down" : ""), m > 0 ? `🎉 Você subiu para ${lg.name}!` : m < 0 ? `Você desceu para ${lg.name}. Bora voltar!` : `Você ficou na ${lg.name}${P.lastWeek.rank ? ` (${P.lastWeek.rank}º lugar)` : ""}.`));
    setStat("lastWeekSeen", P.lastWeek.week);
  }
  const sw = el("div", "lx-seg");
  [["league", "Liga"], ["friends", "Amigos"]].forEach(([k, l]) => sw.append(button(l, boardMode === k ? "on" : "", () => { boardMode = k; render(); })));
  top.append(sw);
  body.append(top);
  const list = el("ol", "lx-board");
  body.append(list);
  list.append(el("li", "lx-muted", "Carregando…"));
  let rows = [];
  try { rows = boardMode === "league" ? await leagueBoard() : await friendsBoard(); }
  catch (e) { console.warn(e); list.replaceChildren(el("li", "lx-muted", "Não foi possível carregar o ranking agora.")); return; }
  list.replaceChildren();
  if (!rows.length) list.append(el("li", "lx-muted", "Ninguém pontuou nesta liga ainda. Faça uma lição e assuma a liderança!"));
  const up = Math.max(3, Math.ceil(rows.length * 0.3));
  rows.forEach((r, i) => {
    const li = el("li", "lx-row" + (r.uid === state.me.uid ? " me" : "") + (boardMode === "league" && i < up ? " up" : ""));
    li.append(el("span", "lx-pos", i < 3 ? ["🥇", "🥈", "🥉"][i] : String(i + 1)));
    const av = el("span", "avatar lx-av"); avatar(av, r.name || "?"); li.append(av);
    const who = el("div", "lx-who"); who.append(el("b", "", r.name || "?"), el("small", "", `${worldName(r.course || "")} · 🔥 ${r.streak || 0}`));
    li.append(who, el("b", "lx-xp", r.wxp + " XP"));
    if (r.uid !== state.me.uid && friendList().some(f => f.uid === r.uid)) li.append(button("⚔️", "lx-ghost", () => challengePick(null, { uid: r.uid, username: r.name })));
    list.append(li);
    if (boardMode === "league" && i === up - 1 && rows.length > up) list.append(el("li", "lx-zone", "▲ zona de promoção"));
  });
  if (boardMode === "friends" && rows.length < 3) body.append(inviteCard());
}

/* ---------- parceiros (troca de idiomas) ---------- */
async function partnersTab(body, P) {
  const lang = P.course;
  const intro = el("div", "lx-hero small");
  intro.append(el("h2", "", `Nativos de ${worldName(lang)}`), el("p", "", `Converse com quem fala ${worldName(lang)} de verdade. Os parceiros perfeitos estão aprendendo ${worldName(P.native)}: você ensina, eles te ensinam.`));
  body.append(intro);
  const list = el("div", "lx-people");
  body.append(list);
  list.append(el("p", "lx-muted", "Procurando parceiros…"));
  try {
    const rows = await partners(lang);
    list.replaceChildren();
    if (!rows.length) {
      list.append(el("p", "lx-muted", `Ainda não há nativos de ${worldName(lang)} no Papo. Convide alguém: quando a pessoa entrar, vocês dois ganham ⚡20.`));
      list.append(inviteCard());
    }
    rows.forEach(r => list.append(personCard(r, lang)));
  } catch (e) { console.warn(e); list.replaceChildren(el("p", "lx-muted", "Não foi possível buscar parceiros agora.")); }
  // quem aprende a minha língua
  const help = el("div", "lx-card");
  help.append(el("h3", "", `🧑‍🏫 Quem está aprendendo ${worldName(P.native)}`), el("p", "lx-muted", "Ajude e ganhe a medalha Professor nativo corrigindo frases."));
  body.append(help);
  try {
    const rows = await learnersOf(P.native);
    if (!rows.length) help.append(el("p", "lx-muted", "Ninguém por enquanto."));
    rows.slice(0, 12).forEach(r => help.append(personCard(r, P.native, true)));
  } catch (e) { /* ignora */ }
}
function personCard(r, lang, helper = false) {
  const card = el("div", "lx-person" + (r.mutual ? " mutual" : ""));
  const av = el("span", "avatar lx-av"); avatar(av, r.name || "?");
  const who = el("div", "lx-who");
  who.append(el("b", "", r.name || "?"));
  who.append(el("small", "", helper ? `Aprende ${worldName(lang)} · ${LEAGUES[r.league || 0].icon} ${r.xp || 0} XP` : `Nativo · aprende ${(r.learning || []).map(worldName).join(", ") || "—"}`));
  if (r.mutual) who.append(el("span", "lx-tag", "⭐ troca perfeita"));
  card.append(av, who);
  const acts = el("div", "lx-person-acts");
  const friend = friendList().find(f => f.uid === r.uid);
  if (friend) {
    acts.append(button("💬", "lx-ghost", () => openChat({ uid: friend.uid, username: friend.username })));
    acts.append(button("📞", "lx-ghost", () => startCall({ uid: friend.uid, username: friend.username }, false)));
  } else {
    const req = requestWith(r.uid);
    const b = button(req ? "Pedido enviado" : "＋ Adicionar", "lx-ghost", async () => {
      b.disabled = true;
      try { await sendRequest(r.uid, r.name); bumpStat("partners"); toast(`Pedido enviado para ${r.name}. Quando aceitar, vocês podem conversar e ligar.`); b.textContent = "Pedido enviado"; }
      catch (e) { console.warn(e); b.disabled = false; toast("Não foi possível enviar o pedido."); }
    });
    if (req) b.disabled = true;
    acts.append(b);
  }
  card.append(acts);
  return card;
}

/* ---------- desafios ---------- */
function pickFriend(title, fn) {
  const fl = friendList();
  if (!fl.length) return toast("Adicione amigos primeiro (aba Parceiros ou Amigos).");
  modal((card, close) => {
    card.classList.add("lx-modal");
    card.append(el("h2", "", title));
    const list = el("div", "lx-people");
    fl.forEach(f => {
      const b = button("", "lx-person pick", async () => { close(); try { await fn(f); } catch (e) { console.warn(e); toast("Não deu certo agora."); } });
      const av = el("span", "avatar lx-av"); avatar(av, f.username);
      b.append(av, el("b", "", f.username));
      list.append(b);
    });
    card.append(list);
  });
}
function challengePick(unitId, friend = null) {
  const P = profile();
  progress(P.course).then(p => {
    const u = unitId || UNITS.filter((x, i) => unlocked(p, i)).pop().id;
    const go = async f => {
      const id = await sendChallenge(f, P.course, u);
      toast(`⚔️ Desafio enviado para ${f.username}! Agora é a sua vez.`);
      playDuel(id);
    };
    friend ? go(friend) : pickFriend("Desafiar quem?", go);
  });
}
async function playDuel(id) {
  const ch = await getChallenge(id);
  if (!ch) return toast("Desafio não encontrado.");
  if (ch.scores?.[state.me.uid]) { tab = "duels"; return openIdiomas("duels"); }
  let cards;
  try { cards = await cardsFor(ch.lang, ch.unit); } catch (e) { return toast("O tradutor gratuito não respondeu agora."); }
  const ex = buildLesson(cards, { level: 1, strengthOf: () => 1, seed: ch.seed, count: 8 });
  const tally = { xp: 0 };
  const p = await progress(ch.lang);
  const res = await play(ex, { title: "Desafio", lang: ch.lang, allCards: cards, retryWrong: false, onAnswer: answerHook(p, tally) });
  if (!res.done) return;
  await saveScore(id, res.correct, res.seconds).catch(e => console.warn(e));
  const after = await getChallenge(id);
  const w = after && duelWinner(after);
  const other = ch.from === state.me.uid ? ch.toName : ch.fromName;
  await finishRun(res, tally, { lang: ch.lang, title: w ? (w === "tie" ? "Empate!" : w === state.me.uid ? `Você venceu ${other}! 🏆` : `${other} venceu desta vez`) : `Feito! Agora é a vez de ${other}` });
  openIdiomas("duels");
}
async function duels(body) {
  const box = el("div", "lx-hero small");
  box.append(el("h2", "", "⚔️ Desafios"), el("p", "", "Os dois fazem os mesmos exercícios. Ganha quem acertar mais; no empate, quem for mais rápido. Cada vitória vale ⚡3."));
  box.append(button("Desafiar um amigo", "primary", () => challengePick(null)));
  body.append(box);
  const list = el("div", "lx-duels");
  body.append(list);
  list.append(el("p", "lx-muted", "Carregando…"));
  let all = [];
  try { all = await myChallenges(); } catch (e) { console.warn(e); list.replaceChildren(el("p", "lx-muted", "Não foi possível carregar os desafios.")); return; }
  list.replaceChildren();
  if (!all.length) list.append(el("p", "lx-muted", "Nenhum desafio ainda."));
  all.forEach(ch => {
    const mine = ch.scores?.[state.me.uid], otherUid = ch.from === state.me.uid ? ch.to : ch.from;
    const theirs = ch.scores?.[otherUid], other = ch.from === state.me.uid ? ch.toName : ch.fromName;
    const w = duelWinner(ch), u = unitById(ch.unit);
    const row = el("div", "lx-duel" + (w === state.me.uid ? " won" : w && w !== "tie" ? " lost" : ""));
    const t = el("div", "lx-who");
    t.append(el("b", "", `vs ${other}`), el("small", "", `${worldName(ch.lang)} · ${u?.icon || ""} ${u?.title || ""}`));
    row.append(t);
    const sc = el("div", "lx-score");
    sc.append(el("b", "", mine ? `${mine.c}` : "–"), el("span", "", "×"), el("b", "", theirs ? `${theirs.c}` : "–"));
    row.append(sc);
    if (!mine) row.append(button("Jogar", "primary", () => playDuel(ch.id)));
    else if (!theirs) row.append(el("small", "lx-muted", "esperando…"));
    else row.append(el("span", "lx-res", w === "tie" ? "Empate" : w === state.me.uid ? "Vitória 🏆" : "Derrota"));
    list.append(row);
  });
}

/* ---------- grupos de estudo ---------- */
async function groups(body, P) {
  const lang = P.course;
  const box = el("div", "lx-hero small");
  box.append(el("h2", "", `👥 Grupos de ${worldName(lang)}`), el("p", "", "Cada grupo é um servidor do Papo com canais de frase do dia, dúvidas, escrita e salas de voz para conversação."));
  box.append(button("Criar grupo de estudo", "primary", () => newGroup(lang)));
  body.append(box);
  const list = el("div", "lx-people");
  body.append(list);
  try {
    const rows = await studyGroups(lang);
    if (!rows.length) list.append(el("p", "lx-muted", "Nenhum grupo ainda. Crie o primeiro e convide a galera!"));
    rows.forEach(g => {
      const c = el("div", "lx-person");
      c.append(el("span", "lx-av lx-gico", "👥"));
      const who = el("div", "lx-who"); who.append(el("b", "", g.name), el("small", "", g.about || `criado por ${g.ownerName}`));
      c.append(who, button(g.joined ? "Abrir" : "Entrar", g.joined ? "lx-ghost" : "primary", async b => {
        b.disabled = true;
        try { await joinStudyGroup(g); } catch (e) { console.warn(e); toast("Não foi possível entrar. O convite do grupo pode ter mudado."); b.disabled = false; }
      }));
      list.append(c);
    });
  } catch (e) { console.warn(e); list.append(el("p", "lx-muted", "Não foi possível carregar os grupos.")); }
}
function newGroup(lang) {
  modal((card, close) => {
    card.append(el("h2", "", "Novo grupo de estudo"));
    const name = input("text", `Clube de ${worldName(lang)}`, { maxLength: 40 });
    const about = input("text", "", { maxLength: 120, placeholder: "ex.: conversação às quartas, 20h" });
    card.append(field("Nome", name), field("Sobre (opcional)", about));
    const acts = el("div", "srv-actions");
    acts.append(button("Criar", "primary", async b => {
      b.disabled = true;
      try { await createStudyGroup(lang, name.value.trim() || `Clube de ${worldName(lang)}`, about.value.trim()); close(); toast("Grupo criado! Convide amigos pelo botão de convite do servidor."); }
      catch (e) { console.warn(e); toast("Não foi possível criar o grupo."); b.disabled = false; }
    }));
    card.append(acts);
  });
}

/* ---------- conquistas ---------- */
function questsCard(P) {
  const q = quests();
  const c = el("div", "lx-card lx-quests");
  c.append(el("h3", "", "🎯 Missões do dia"));
  q.list.forEach(it => {
    const r = el("div", "lx-quest" + (it.done ? " done" : ""));
    const bar = el("div", "lx-qbar"), f = el("i"); f.style.width = (it.cur / it.goal) * 100 + "%"; bar.append(f);
    r.append(el("span", "", it.done ? "✅" : "⬜"), el("div", "", ""));
    r.lastChild.append(el("b", "", it.text), bar);
    r.append(el("small", "", `${it.cur}/${it.goal}`));
    c.append(r);
  });
  const all = q.list.every(i => i.done);
  const chest = button(q.chest ? "🎁 Baú aberto" : all ? "🎁 Abrir baú!" : "🎁 Complete as 3 para abrir o baú", "lx-chest" + (all && !q.chest ? " ready" : ""), () => {
    const prize = openChest();
    if (prize) { sfx("success"); burst("⚡"); toast(`🎁 +${prize} ⚡ faíscas!`); render(); }
  });
  chest.disabled = q.chest || !all;
  c.append(chest);
  return c;
}
function inviteCard() {
  const P = profile();
  const c = el("div", "lx-card lx-invite");
  c.append(el("h3", "", "📣 Convide e ganhe"), el("p", "", `Cada amigo que entrar pelo seu link dá ⚡20 para você e ⚡20 para ele. Você já trouxe ${P.invited || 0}.`));
  const row = el("div", "lx-invite-row");
  row.append(button("Copiar link", "lx-ghost", async b => { try { await navigator.clipboard.writeText(inviteLink()); b.textContent = "Copiado!"; } catch (e) { toast(inviteLink(), 8000); } }));
  row.append(button("Cartão de progresso", "primary", () => shareProgress()));
  c.append(row);
  return c;
}
function me(body, P) {
  const top = el("div", "lx-me-top");
  const st = (v, l) => { const b = el("div", "lx-stat"); b.append(el("b", "", String(v)), el("small", "", l)); top.append(b); };
  st("🔥 " + P.streak, "sequência"); st("🏔️ " + (P.best || 0), "recorde"); st("⚡ " + P.xp, "XP total"); st("📚 " + (P.lessons || 0), "lições");
  body.append(top);
  // atividade dos últimos 14 dias
  const hist = el("div", "lx-card");
  hist.append(el("h3", "", "📈 Últimos 14 dias"));
  const bars = el("div", "lx-hist");
  const max = Math.max(P.goal, ...Object.values(P.hist || {}));
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const v = P.hist?.[k] || 0;
    const b = el("div", "lx-hbar" + (v >= P.goal ? " hit" : ""));
    const h = el("i"); h.style.height = Math.max(3, (v / max) * 100) + "%";
    b.title = `${d.toLocaleDateString("pt-BR")}: ${v} XP`;
    b.append(h, el("small", "", "DSTQQSS"[d.getDay()]));
    bars.append(b);
  }
  hist.append(bars);
  body.append(questsCard(P), hist);
  const md = el("div", "lx-card");
  const ms = medalState();
  md.append(el("h3", "", `🏅 Medalhas · ${ms.filter(m => m.done).length}/${ms.length}`));
  const grid = el("div", "lx-medals");
  ms.forEach(m => {
    const b = el("div", "lx-medal" + (m.done ? " got" : ""));
    b.title = m.desc;
    b.append(el("span", "", m.icon), el("b", "", m.name), el("small", "", m.done ? "Conquistada" : `${m.cur}/${m.goal}`));
    grid.append(b);
  });
  md.append(grid);
  body.append(md, shopCard(P), inviteCard());
  const opts = el("div", "lx-card");
  opts.append(el("h3", "", "⚙️ Preferências"));
  const mic = el("label", "lx-opt-row");
  const cb = input("checkbox"); cb.checked = store.get("papo-lx-mic", "1") === "1";
  cb.onchange = () => store.set("papo-lx-mic", cb.checked ? "1" : "0");
  mic.append(cb, el("span", "", "Exercícios de fala (microfone)"));
  const nat = el("select", "lx-select");
  WORLD.forEach(([c, n]) => { const o = el("option", "", n); o.value = c; nat.append(o); });
  nat.value = P.native; nat.onchange = () => { setNative(nat.value); clearPacksNote(); };
  opts.append(mic, field("Minha língua nativa", nat), button("Meta diária", "lx-ghost", goalPicker));
  body.append(opts);
}
const clearPacksNote = () => toast("Língua nativa atualizada. Os significados vão aparecer nela.");

/* ---------- ligação com o resto do app ---------- */
export function initIdiomas() {
  captureParams();
  $("rail-idiomas").onclick = () => openIdiomas();
  document.addEventListener("viewchange", () => {
    $("rail-idiomas").classList.toggle("on", !$("view-idiomas").classList.contains("hidden"));
  });
  document.addEventListener("papo:navigate", e => {
    const l = e.detail;
    if (l?.type !== "idiomas") return;
    openIdiomas(l.tab || "path").then(() => { if (l.id) playDuel(l.id); });
  });
  document.addEventListener("lx-quest", () => { sfx("success"); toast("🎯 Missão cumprida! +5 ⚡"); });
}
export async function startIdiomas() {
  ready = loadProfile();
  await ready;
  onProfile(() => refreshDue());
  refreshDue();
  await settleReferrals();
  const P = profile();
  if (P.shieldUsed) { toast(`🛡️ Seu escudo salvou sua sequência de ${P.streak} dias!`, 6000); P.shieldUsed = 0; }
  if (P.lostStreak) { toast(`Sua sequência de ${P.lostStreak} dias acabou. Comece outra hoje! 🔥`, 6000); P.lostStreak = 0; }
  const d = pendingDuel();
  if (d) openIdiomas("duels").then(() => playDuel(d));
  else if (new URLSearchParams(location.search).get("aprender") && !P.course) openIdiomas();
}
export function stopIdiomas() { clearProgressCache(); ready = null; }
