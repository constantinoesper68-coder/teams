/* ==========================================================
   Busca rápida (Ctrl+K / Cmd+K): pula para qualquer amigo, grupo,
   servidor, canal, reunião ou tela — como a barra de comandos do Teams.
   ========================================================== */
import { $ } from "./utils.js";
import { state } from "./state.js";
import { el, svg } from "./ui.js";
import { friendList } from "./friends.js";
import { openChat } from "./chat.js";
import { myGroups, showGroup } from "./groups.js";
import { myServers } from "./servers.js";
import { openCalendar, upcomingMeetings } from "./calendar.js";
import { openDiscover } from "./discover.js";
import { toggleActivity, navigate } from "./inbox.js";
import { hhmm } from "./utils.js";

let open = false, sel = 0, results = [];

const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function items() {
  const list = [];
  const go = (ico, label, sub, kind, run) => list.push({ ico, label, sub, kind, run });
  go("🧭", "Descobrir", "Notícias de cripto, tecnologia e desenvolvimento", "Tela", () => openDiscover());
  go("🪙", "Cripto", "Cotações e tokens em destaque", "Tela", () => openDiscover("crypto"));
  go("🦄", "DEX", "Hyperliquid, Jupiter, Raydium, Uniswap…", "Tela", () => openDiscover("dex"));
  go("📈", "Análises", "Medo e ganância, on-chain, derivativos, DeFi, calculadora", "Tela", () => openDiscover("insights"));
  go("📅", "Calendário", "Reuniões marcadas", "Tela", () => openCalendar());
  go("🔔", "Atividade", "Menções, convites e tarefas", "Tela", () => setTimeout(toggleActivity, 0));
  go("👥", "Amigos", "Lista de amigos e pedidos", "Tela", () => $("home").click());
  go("⚙️", "Configurações", "Tema, sons e conta", "Tela", () => $("open-settings").click());
  for (const f of friendList()) go("👤", f.username, "Conversa direta", "Amigo", () => openChat(f));
  for (const g of myGroups()) go("👪", g.title, `${g.members.length} pessoas`, "Grupo", () => showGroup(g.id));
  for (const s of myServers()) {
    go("🏠", s.name, "Servidor", "Servidor", () => navigate({ type: "channel", serverId: s.id }));
    for (const c of (s.channels || [])) {
      if (c.type === "text") go("#", c.name, s.name, "Canal", () => navigate({ type: "channel", serverId: s.id, channelId: c.id }));
    }
  }
  for (const m of upcomingMeetings()) {
    const d = new Date(m.start.toMillis());
    go("📅", m.title, `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} às ${hhmm(d)}`, "Reunião", () => openCalendar(m.id));
  }
  return list;
}

function search(q) {
  const all = items();
  if (!q) return all.filter(i => i.kind !== "Canal").slice(0, 12);
  const n = norm(q);
  return all.map(i => {
    const l = norm(i.label);
    const score = l === n ? 0 : l.startsWith(n) ? 1 : l.includes(n) ? 2 : norm(i.sub).includes(n) ? 3 : 9;
    return { ...i, score };
  }).filter(i => i.score < 9).sort((a, b) => a.score - b.score || a.label.localeCompare(b.label, "pt-BR")).slice(0, 20);
}

function paint() {
  const box = $("pal-list");
  box.replaceChildren();
  if (!results.length) box.append(el("div", "pal-empty", "Nada encontrado."));
  results.forEach((r, i) => {
    const b = el("button", "pal-item" + (i === sel ? " on" : "")); b.type = "button";
    b.append(el("span", "pal-ico", r.ico));
    const t = el("span", "pal-text"); t.append(el("b", "", r.label), el("small", "", r.sub));
    b.append(t, el("span", "pal-kind", r.kind));
    b.onmouseenter = () => { sel = i; box.querySelectorAll(".pal-item").forEach((x, j) => x.classList.toggle("on", j === i)); };
    b.onclick = () => run(r);
    box.append(b);
  });
  box.querySelector(".pal-item.on")?.scrollIntoView({ block: "nearest" });
}

function run(r) { close(); r.run(); }

function close() { open = false; $("palette")?.remove(); }

export function openPalette() {
  if (!state.me || open) return;
  open = true;
  const wrap = el("div", "palette"); wrap.id = "palette";
  wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-label", "Busca rápida");
  const card = el("div", "pal-card");
  const bar = el("div", "pal-bar"); bar.innerHTML = svg("search");
  const inp = el("input"); inp.placeholder = "Ir para amigo, grupo, canal, reunião ou tela…"; inp.setAttribute("aria-label", "Buscar");
  bar.append(inp, el("kbd", "", "Esc"));
  const list = el("div", "pal-list"); list.id = "pal-list";
  const foot = el("div", "pal-foot", "↑↓ para navegar · Enter para abrir · Ctrl+K a qualquer momento");
  card.append(bar, list, foot);
  wrap.append(card);
  wrap.addEventListener("mousedown", e => { if (e.target === wrap) close(); });
  document.body.append(wrap);
  results = search(""); sel = 0; paint();
  inp.oninput = () => { results = search(inp.value.trim()); sel = 0; paint(); };
  inp.onkeydown = e => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, results.length - 1); paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); paint(); }
    else if (e.key === "Enter") { e.preventDefault(); if (results[sel]) run(results[sel]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  inp.focus();
}

export function initPalette() {
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      open ? close() : openPalette();
    }
  });
  $("quick-search")?.addEventListener("click", openPalette);
}
