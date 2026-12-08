/* ==========================================================
   Idiomas: tela da lição (tela cheia).
   Tipos de exercício: apresentação, escolha (os dois sentidos),
   montar a frase com blocos, ouvir e montar, escrever, falar
   no microfone e ligar os pares.
   ========================================================== */
import { el, button, svg } from "./ui.js";
import { sfx } from "./sound.js";
import { burst } from "./fx.js";
import {
  say, listen, canHear, canSpeak, similarity, words, norm, shuffle, latin, noSpaces, boostOn
} from "./idiomas-core.js";
import { worldName } from "./idiomas-data.js";

const PRAISE = ["Mandou bem!", "Isso aí!", "Perfeito!", "Show!", "Arrasou!", "Na mosca!", "Fluente vindo aí!"];
const pick = a => a[Math.floor(Math.random() * a.length)];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Monta os exercícios de uma lição.
 * cards: itens com target/meaning. level: coroas da unidade (0-3).
 */
export function buildLesson(cards, { level = 0, strengthOf = () => 0, seed = null, count = 10 } = {}) {
  const lang = cards[0].lang;
  // no desafio (seed) todos recebem os mesmos exercícios, sem depender do aparelho
  const hear = seed === null && canHear(lang), speak = seed === null && canSpeak();
  const pool = shuffle(cards, seed);
  const list = [];
  const fresh = pool.filter(c => strengthOf(c.id) === 0).slice(0, level === 0 ? 4 : 2);
  fresh.forEach(c => list.push({ type: "intro", card: c }));
  let i = 0;
  while (list.filter(x => x.type !== "intro").length < count) {
    const c = pool[i++ % pool.length], s = strengthOf(c.id) + level;
    const types = ["mcMeaning", "mcTarget", "build"];
    if (s >= 1) types.push("build");
    if (hear && s >= 1) types.push("listen");
    if (speak && s >= 1 && seed === null) types.push("speak");
    if (s >= 2 && latin(c.target) && seed === null) types.push("type");
    list.push({ type: types[seed === null ? Math.floor(Math.random() * types.length) : (i * 7 + seed) % types.length], card: c });
  }
  // depois das apresentações, as palavras novas aparecem logo em seguida
  const intros = list.filter(x => x.type === "intro"), rest = list.filter(x => x.type !== "intro");
  const out = [];
  intros.forEach(x => { out.push(x); out.push({ type: "mcMeaning", card: x.card }); });
  out.push(...rest.slice(0, Math.max(4, count - intros.length)));
  if (cards.length >= 4) out.push({ type: "match", cards: shuffle(cards, seed).slice(0, 5) });
  return out;
}

/**
 * Abre a lição. Devolve uma Promise com o resultado:
 * { done, correct, total, combo, results: [{id, ok, type}], seconds }
 */
export function play(exercises, { title = "", lang, allCards = [], onAnswer = null, stopWhen = null, retryWrong = true } = {}) {
  return new Promise(resolve => {
    const root = el("div", "lx-play");
    root.setAttribute("role", "dialog"); root.setAttribute("aria-label", title || "Lição");
    const top = el("div", "lx-play-top");
    const quit = button("", "lx-x", () => finish(false));
    quit.innerHTML = svg("close"); quit.title = "Sair da lição"; quit.setAttribute("aria-label", "Sair da lição");
    const bar = el("div", "lx-bar"), fill = el("i");
    bar.append(fill);
    const combo = el("span", "lx-combo");
    top.append(quit, bar, combo);
    if (boostOn()) top.append(el("span", "lx-boost", "XP x2"));
    const stage = el("div", "lx-stage"), foot = el("div", "lx-foot");
    root.append(top, stage, foot);
    document.body.append(root);
    document.body.classList.add("lx-open");

    const queue = [...exercises];
    const results = [];
    let idx = 0, streak = 0, bestCombo = 0, total = queue.filter(e => e.type !== "intro").length;
    const started = Date.now();
    const onKey = e => {
      if (e.key === "Escape") finish(false);
      if (e.key === "Enter" && foot.querySelector("button.primary:not(:disabled)") && document.activeElement?.tagName !== "BUTTON") {
        e.preventDefault(); foot.querySelector("button.primary").click();
      }
    };
    document.addEventListener("keydown", onKey);

    function finish(done) {
      document.removeEventListener("keydown", onKey);
      speechSynthesis?.cancel?.();
      root.remove();
      document.body.classList.remove("lx-open");
      resolve({ done, results, correct: results.filter(r => r.ok).length, total: results.length, combo: bestCombo, seconds: Math.round((Date.now() - started) / 1000) });
    }

    function progress() {
      const graded = results.length;
      fill.style.width = Math.min(100, (graded / Math.max(1, total)) * 100) + "%";
      combo.textContent = streak >= 3 ? `🔥 ${streak} seguidas` : "";
      combo.classList.toggle("hot", streak >= 3);
    }

    function next() {
      progress();
      if (stopWhen && stopWhen(results)) return finish(true);
      if (idx >= queue.length) return finish(true);
      const ex = queue[idx++];
      stage.replaceChildren(); foot.replaceChildren();
      stage.classList.remove("in"); void stage.offsetWidth; stage.classList.add("in");
      (KINDS[ex.type] || KINDS.mcMeaning)(ex);
    }

    // pé da tela: botão Verificar e depois a faixa de resultado
    function checkBar(getAnswer, { canSkip = false, skipText = "Pular", onSkip = null } = {}) {
      const go = button("Verificar", "primary lx-go");
      go.disabled = true;
      const row = el("div", "lx-foot-row");
      if (canSkip) row.append(button(skipText, "lx-ghost", () => (onSkip ? onSkip() : null)));
      row.append(go);
      foot.replaceChildren(row);
      return { go, enable: v => { go.disabled = !v; } , getAnswer };
    }

    function verdict(ex, ok, answerText, extra = "") {
      if (ex.type !== "intro") {
        results.push({ id: ex.card?.id || null, ok, type: ex.type });
        if (ok) { streak++; bestCombo = Math.max(bestCombo, streak); } else streak = 0;
        onAnswer?.(ex, ok, streak);
      }
      sfx(ok ? "react" : "error");
      if (ok && streak > 0 && streak % 5 === 0 && !calm()) burst("🔥", innerWidth / 2, innerHeight - 120, 14);
      // errou: a frase volta no fim da lição
      if (!ok && retryWrong && ex.card && !ex.retry && ex.type !== "match") { queue.push({ ...ex, retry: true }); total++; }
      progress();
      const box = el("div", "lx-verdict " + (ok ? "ok" : "bad"));
      const txt = el("div", "lx-v-txt");
      txt.append(el("b", "", ok ? pick(PRAISE) : "Resposta certa:"));
      if (!ok && answerText) txt.append(el("span", "lx-v-ans", answerText));
      if (extra) txt.append(el("small", "", extra));
      const cont = button("Continuar", "primary lx-go", next);
      box.append(txt);
      if (ex.card && lang) box.append(button("🔊", "lx-ghost lx-say", () => say(ex.card.target, lang)));
      box.append(cont);
      foot.replaceChildren(box);
      setTimeout(() => cont.focus(), 30);
    }

    const prompt = (label, big, audioText) => {
      const h = el("div", "lx-prompt");
      h.append(el("small", "lx-kind", label));
      if (big) {
        const b = el("div", "lx-big");
        if (audioText) {
          const s = button("🔊", "lx-speaker", () => say(audioText, lang));
          s.title = "Ouvir"; b.append(s);
        }
        b.append(el("span", "", big));
        h.append(b);
      }
      stage.append(h);
      return h;
    };

    function options(list, label, onPick) {
      const grid = el("div", "lx-options");
      list.forEach((o, i) => {
        const b = button("", "lx-opt");
        b.append(el("kbd", "", String(i + 1)), el("span", "", label(o)));
        b.onclick = () => { grid.querySelectorAll(".lx-opt").forEach(x => x.classList.remove("on")); b.classList.add("on"); onPick(o, b); };
        grid.append(b);
      });
      stage.append(grid);
      const keys = e => { const n = +e.key; if (n >= 1 && n <= list.length && document.body.contains(grid)) grid.children[n - 1].click(); };
      document.addEventListener("keydown", keys);
      const obs = new MutationObserver(() => { if (!document.body.contains(grid)) { document.removeEventListener("keydown", keys); obs.disconnect(); } });
      obs.observe(stage, { childList: true });
      return grid;
    }

    const others = (card, n, key) => {
      const seen = new Set([norm(card[key])]);
      return shuffle(allCards.filter(c => c.id !== card.id)).filter(c => { const k = norm(c[key]); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, n);
    };

    // blocos de palavras para montar a frase
    function tiles(ex) {
      const card = ex.card;
      const target = words(card.target, lang);
      const decoys = shuffle(others(card, 6, "target").flatMap(c => words(c.target, lang)))
        .filter(w => !target.some(t => norm(t) === norm(w))).slice(0, Math.min(4, Math.max(2, 7 - target.length)));
      const answer = el("div", "lx-answer"), bank = el("div", "lx-bank");
      const chosen = [];
      const bar = checkBar();
      const sync = () => bar.enable(chosen.length > 0);
      shuffle([...target, ...decoys]).forEach(w => {
        const t = button(w, "lx-tile");
        t.onclick = () => {
          if (t.parentElement === bank) {
            const ghost = el("span", "lx-tile ghost", w); t.ghost = ghost; bank.replaceChild(ghost, t); answer.append(t); chosen.push(t);
            if (canHear(lang) && !noSpaces(lang)) say(w, lang);
          } else {
            t.ghost.replaceWith(t); chosen.splice(chosen.indexOf(t), 1);
          }
          sync();
        };
        bank.append(t);
      });
      stage.append(answer, bank);
      bar.go.onclick = () => {
        const got = chosen.map(t => t.textContent).join(" "), want = target.join(" ");
        const ok = norm(got).replace(/\s/g, "") === norm(want).replace(/\s/g, "");
        if (ok && canHear(lang)) say(card.target, lang);
        verdict(ex, ok, card.target);
      };
    }

    const KINDS = {
      intro(ex) {
        const c = ex.card;
        stage.append(el("small", "lx-kind new", "✨ Palavra nova"));
        const big = el("div", "lx-intro");
        const s = button("🔊", "lx-speaker big", () => say(c.target, lang));
        big.append(s, el("b", "", c.target), el("span", "", c.meaning));
        const slow = button("🐢 devagar", "lx-ghost", () => say(c.target, lang, true));
        stage.append(big, slow);
        if (canHear(lang)) setTimeout(() => say(c.target, lang), 250);
        else stage.append(el("p", "lx-tip", "Este aparelho não tem voz para " + worldName(lang) + ". Instale a voz nas configurações do sistema para ouvir a pronúncia."));
        const go = button("Entendi", "primary lx-go", next);
        const row = el("div", "lx-foot-row"); row.append(go);
        foot.append(row); setTimeout(() => go.focus(), 30);
      },
      mcMeaning(ex) {
        const c = ex.card;
        prompt("O que significa?", c.target, canHear(lang) ? c.target : null);
        if (canHear(lang) && !ex.retry) setTimeout(() => say(c.target, lang), 200);
        let chosen = null;
        const bar = checkBar();
        options(shuffle([c, ...others(c, 3, "meaning")]), o => o.meaning, o => { chosen = o; bar.enable(true); });
        bar.go.onclick = () => verdict(ex, chosen.id === c.id || norm(chosen.meaning) === norm(c.meaning), c.meaning);
      },
      mcTarget(ex) {
        const c = ex.card;
        prompt("Como se diz em " + worldName(lang) + "?", c.meaning);
        let chosen = null;
        const bar = checkBar();
        options(shuffle([c, ...others(c, 3, "target")]), o => o.target, o => { chosen = o; bar.enable(true); if (canHear(lang)) say(o.target, lang); });
        bar.go.onclick = () => verdict(ex, chosen.id === c.id || norm(chosen.target) === norm(c.target), c.target);
      },
      build(ex) {
        prompt("Monte a frase em " + worldName(lang), ex.card.meaning);
        tiles(ex);
      },
      listen(ex) {
        const c = ex.card;
        const h = prompt("Ouça e monte o que ouviu");
        const row = el("div", "lx-listen");
        const a = button("🔊", "lx-speaker huge", () => say(c.target, lang));
        const b = button("🐢", "lx-speaker", () => say(c.target, lang, true));
        row.append(a, b); h.append(row);
        setTimeout(() => say(c.target, lang), 250);
        tiles(ex);
      },
      type(ex) {
        const c = ex.card;
        prompt("Escreva em " + worldName(lang), c.meaning);
        const inp = el("textarea", "lx-input");
        inp.rows = 2; inp.placeholder = "Digite aqui…"; inp.lang = lang; inp.spellcheck = false;
        inp.setAttribute("autocapitalize", "off");
        stage.append(inp);
        const bar = checkBar();
        inp.oninput = () => bar.enable(inp.value.trim().length > 0);
        inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); if (!bar.go.disabled) bar.go.click(); } };
        setTimeout(() => inp.focus(), 60);
        bar.go.onclick = () => {
          const s = similarity(inp.value, c.target);
          const ok = s >= 0.85;
          verdict(ex, ok, c.target, ok && s < 1 ? "Quase perfeito: confira acentos e letras." : "");
        };
      },
      speak(ex) {
        const c = ex.card;
        prompt("Fale em voz alta", c.target, c.target);
        stage.append(el("p", "lx-tip", c.meaning));
        const mic = button("🎙️", "lx-mic");
        mic.title = "Toque e fale"; mic.setAttribute("aria-label", "Toque e fale");
        const heard = el("p", "lx-heard", "Toque no microfone e leia a frase.");
        stage.append(mic, heard);
        let tries = 0;
        mic.onclick = async () => {
          mic.classList.add("rec"); mic.disabled = true; heard.textContent = "Ouvindo…";
          try {
            const alts = await listen(lang);
            const best = alts.reduce((m, a) => Math.max(m, similarity(a, c.target)), 0);
            heard.textContent = alts[0] ? "Ouvi: “" + alts[0] + "”" : "Não ouvi nada. Tente de novo mais perto do microfone.";
            tries++;
            if (best >= 0.7) verdict(ex, true, c.target, best < 0.95 ? `Pronúncia ${Math.round(best * 100)}%` : "Pronúncia 100%");
            else if (tries >= 2 && alts[0]) verdict(ex, false, c.target, `Pronúncia ${Math.round(best * 100)}%. Ouça e tente de novo na revisão.`);
          } catch (e) {
            heard.textContent = e === "not-allowed" ? "O microfone está bloqueado. Libere no navegador ou pule." : "O reconhecimento de voz falhou. Tente de novo ou pule.";
          } finally { mic.classList.remove("rec"); mic.disabled = false; }
        };
        const bar = checkBar(null, { canSkip: true, skipText: "Não posso falar agora", onSkip: () => { total--; next(); } });
        bar.go.textContent = "Ouvir de novo"; bar.go.disabled = false; bar.go.classList.remove("primary"); bar.go.classList.add("lx-ghost");
        bar.go.onclick = () => say(c.target, lang);
      },
      match(ex) {
        prompt("Ligue os pares");
        const wrap = el("div", "lx-match"), left = el("div"), right = el("div");
        wrap.append(left, right); stage.append(wrap);
        let sel = null, done = 0, misses = 0;
        const mk = (c, side) => {
          const b = button(side === "t" ? c.target : c.meaning, "lx-pair");
          b.dataset.id = c.id; b.dataset.side = side;
          b.onclick = () => {
            if (b.classList.contains("gone")) return;
            if (side === "t" && canHear(lang)) say(c.target, lang);
            if (!sel || sel.dataset.side === side) { sel?.classList.remove("on"); sel = b; b.classList.add("on"); return; }
            if (sel.dataset.id === b.dataset.id) {
              [sel, b].forEach(x => { x.classList.remove("on"); x.classList.add("gone"); });
              sfx("tap"); done++;
              if (done === ex.cards.length) verdict(ex, misses <= 1, "", misses ? `${misses} erro(s)` : "");
            } else {
              misses++; sfx("error");
              [sel, b].forEach(x => { x.classList.add("shake"); setTimeout(() => x.classList.remove("shake", "on"), 400); });
            }
            sel = null;
          };
          return b;
        };
        shuffle(ex.cards).forEach(c => left.append(mk(c, "t")));
        shuffle(ex.cards).forEach(c => right.append(mk(c, "m")));
      }
    };

    next();
  });
}

/** Tela de fim de lição com números e botões extras. */
export function summary({ title, xp, correct, total, combo, seconds, streak, goalHit, medals = [], extra = [] }) {
  return new Promise(resolve => {
    const root = el("div", "lx-play lx-end");
    const acc = total ? Math.round((correct / total) * 100) : 100;
    root.append(el("div", "lx-end-ico", acc === 100 ? "🏆" : acc >= 70 ? "🎉" : "💪"));
    root.append(el("h2", "", title || (acc === 100 ? "Lição perfeita!" : "Lição concluída!")));
    const stats = el("div", "lx-end-stats");
    const st = (v, l, cls) => { const b = el("div", "lx-stat " + cls); b.append(el("b", "", v), el("small", "", l)); stats.append(b); };
    st("+" + xp, "XP", "xp");
    st(acc + "%", "precisão", "acc");
    st(combo, "melhor combo", "combo");
    st(Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"), "tempo", "time");
    root.append(stats);
    if (goalHit) root.append(el("div", "lx-end-streak", `🔥 Meta do dia batida! Sequência de ${streak} dia${streak > 1 ? "s" : ""}`));
    medals.forEach(m => root.append(el("div", "lx-end-medal", `${m.icon} Nova medalha: ${m.name}`)));
    const acts = el("div", "lx-end-acts");
    extra.forEach(([label, fn, cls]) => acts.append(button(label, cls || "lx-ghost", () => { close(); fn(); })));
    const go = button("Continuar", "primary lx-go", () => close());
    acts.append(go);
    root.append(acts);
    document.body.append(root);
    if (!calm()) { burst(acc === 100 ? "💎" : "✨", innerWidth / 2, innerHeight / 2, 26); }
    sfx("success");
    setTimeout(() => go.focus(), 50);
    function close() { root.remove(); resolve(); }
  });
}
