/* ==========================================================
   Abas dos canais de texto (como as abas de um canal do Teams):
   Mensagens | Tarefas | Notas

   servers/{sid}/channels/{cid}/tasks/{tid}
     title, desc, status: "todo" | "doing" | "done", priority: "low" | "normal" | "high",
     assignee (uid | ""), assigneeName, due ("AAAA-MM-DD" | ""), createdBy, createdByName, createdAt, updatedAt
   servers/{sid}/channels/{cid}/notes/main
     text (até 20 000 caracteres), by, byName, at
   ========================================================== */
import { db } from "./firebase.js";
import { collection, doc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast, hhmm, dayLabel, confirmTap } from "./utils.js";
import { state } from "./state.js";
import { sfx } from "./sound.js";
import { el, svg, button, iconBtn, modal, field, input, store, ms, isoDay } from "./ui.js";
import { pushActivity } from "./inbox.js";
import { myServers } from "./servers.js";

const COLS = [
  { id: "todo", label: "A fazer", ico: "📋" },
  { id: "doing", label: "Fazendo", ico: "⚙️" },
  { id: "done", label: "Feito", ico: "✅" }
];
const PRIO = { high: "Alta", normal: "Normal", low: "Baixa" };
const MAX_NOTE = 20000;

let ctx = null;              // { server, channel }
let tab = "posts";
let tasks = [], unsubTasks = null;
let note = null, unsubNote = null, editing = false, dirty = false;
let onlyMine = store.get("papo-tasks-mine") === "1";

const base = () => ["servers", ctx.server.id, "channels", ctx.channel.id];
const tasksCol = () => collection(db, ...base(), "tasks");
const noteRef = () => doc(db, ...base(), "notes", "main");
const memberName = uid => ctx.server.memberNames?.[uid] || "Ex-membro";

/* ---------- barra de abas ---------- */
function ensureTabs() {
  if ($("ch-tabs")) return;
  const bar = el("div", "ch-tabs"); bar.id = "ch-tabs"; bar.setAttribute("role", "tablist");
  const mk = (id, label, ico) => {
    const b = el("button", "ch-tab"); b.type = "button"; b.dataset.tab = id; b.setAttribute("role", "tab");
    b.innerHTML = svg(ico) + `<span>${label}</span>`;
    b.onclick = () => setTab(id);
    return b;
  };
  bar.append(mk("posts", "Mensagens", "chat"), mk("tasks", "Tarefas", "tasks"), mk("notes", "Notas", "note"));
  $("srv-ch-name").after(bar);

  const main = document.querySelector("#view-server .srv-main");
  const tp = el("div", "ws-panel ws-tasks"); tp.id = "ws-tasks";
  const np = el("div", "ws-panel ws-notes"); np.id = "ws-notes";
  main.append(tp, np);
}

function setTab(id) {
  if (tab === "notes" && id !== "notes" && editing && dirty && !confirm("Descartar as alterações nas notas?")) return;
  if (id !== "notes") { editing = false; dirty = false; }
  tab = id;
  if (ctx) store.set("papo-ch-tab-" + ctx.channel.id, id);
  paintTabs();
}

function paintTabs() {
  const main = document.querySelector("#view-server .srv-main");
  if (!main) return;
  main.dataset.tab = ctx ? tab : "posts";
  $("ch-tabs").classList.toggle("hidden", !ctx);
  document.querySelectorAll(".ch-tab").forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on));
  });
  const open = tasks.filter(t => t.status !== "done").length;
  const tb = document.querySelector('.ch-tab[data-tab="tasks"] span');
  if (tb) tb.textContent = open ? `Tarefas (${open})` : "Tarefas";
  if (tab === "tasks") renderTasks();
  if (tab === "notes") renderNotes();
}

/* ---------- troca de canal ---------- */
function onChannel(server, channel) {
  ensureTabs();
  const same = ctx && server && channel && ctx.server.id === server.id && ctx.channel.id === channel.id;
  ctx = server && channel ? { server, channel } : null;
  if (same) return paintTabs();
  if (unsubTasks) unsubTasks(); unsubTasks = null;
  if (unsubNote) unsubNote(); unsubNote = null;
  tasks = []; note = null; editing = false; dirty = false;
  if (!ctx) { tab = "posts"; return paintTabs(); }
  tab = store.get("papo-ch-tab-" + channel.id) || "posts";
  const key = server.id + "/" + channel.id;
  unsubTasks = onSnapshot(tasksCol(), snap => {
    if (!ctx || ctx.server.id + "/" + ctx.channel.id !== key) return;
    tasks = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    paintTabs();
  }, e => { console.warn("Tarefas:", e); });
  unsubNote = onSnapshot(noteRef(), snap => {
    if (!ctx || ctx.server.id + "/" + ctx.channel.id !== key) return;
    note = snap.exists() ? snap.data({ serverTimestamps: "estimate" }) : null;
    if (tab === "notes") renderNotes(true);
  }, e => { console.warn("Notas:", e); });
  paintTabs();
}

/* ---------- Tarefas (quadro estilo Planner) ---------- */
function dueLabel(t) {
  if (!t.due) return null;
  const today = isoDay(new Date());
  const d = new Date(t.due + "T12:00:00");
  const txt = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
  const late = t.status !== "done" && t.due < today;
  return { txt: (t.due === today ? "Hoje" : txt), late };
}

function renderTasks() {
  const box = $("ws-tasks");
  box.replaceChildren();
  const top = el("div", "ws-top");
  const title = el("div", "ws-title"); title.innerHTML = svg("tasks") + "<b>Tarefas do canal</b>";
  const mine = el("label", "check ws-mine"); const cb = input("checkbox"); cb.checked = onlyMine;
  cb.onchange = () => { onlyMine = cb.checked; store.set("papo-tasks-mine", onlyMine ? "1" : "0"); renderTasks(); };
  mine.append(cb, " Só as minhas");
  const total = tasks.length, done = tasks.filter(t => t.status === "done").length;
  const prog = el("div", "ws-progress"); prog.title = `${done} de ${total} concluídas`;
  const bar = el("i"); bar.style.width = total ? (done / total * 100) + "%" : "0"; prog.append(bar);
  top.append(title, prog, el("small", "ws-count", total ? `${done}/${total}` : ""), el("span", "grow"), mine,
    button("+ Nova tarefa", "primary", () => openTask()));
  box.append(top);

  const board = el("div", "kanban");
  const list = onlyMine ? tasks.filter(t => t.assignee === state.me.uid) : tasks;
  for (const c of COLS) {
    const col = el("section", "kb-col"); col.dataset.status = c.id;
    const items = list.filter(t => (t.status || "todo") === c.id)
      .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (ms(a.createdAt) ?? 0) - (ms(b.createdAt) ?? 0));
    const h = el("header", "kb-head"); h.append(el("span", "", `${c.ico} ${c.label}`), el("b", "kb-n", String(items.length)));
    if (c.id === "todo") h.append(iconBtn("plus", "Adicionar tarefa", "kb-add", () => openTask()));
    col.append(h);
    const drop = el("div", "kb-list");
    col.ondragover = e => { e.preventDefault(); col.classList.add("over"); };
    col.ondragleave = () => col.classList.remove("over");
    col.ondrop = e => {
      e.preventDefault(); col.classList.remove("over");
      const id = e.dataTransfer.getData("text/papo-task");
      const t = tasks.find(x => x.id === id);
      if (t && t.status !== c.id) moveTask(t, c.id);
    };
    if (!items.length) drop.append(el("div", "kb-empty", c.id === "done" ? "Nada concluído ainda" : "Sem tarefas aqui"));
    for (const t of items) drop.append(taskCard(t));
    col.append(drop);
    board.append(col);
  }
  box.append(board);
}

function taskCard(t) {
  const card = el("article", "kb-card prio-" + (t.priority || "normal") + (t.status === "done" ? " done" : ""));
  card.draggable = true; card.tabIndex = 0;
  card.ondragstart = e => { e.dataTransfer.setData("text/papo-task", t.id); card.classList.add("drag"); };
  card.ondragend = () => card.classList.remove("drag");
  const check = el("button", "kb-check" + (t.status === "done" ? " on" : "")); check.type = "button";
  check.title = t.status === "done" ? "Reabrir" : "Concluir"; check.setAttribute("aria-label", check.title);
  check.onclick = e => { e.stopPropagation(); moveTask(t, t.status === "done" ? "todo" : "done"); };
  const body = el("div", "kb-body");
  body.append(el("b", "kb-title", t.title));
  if (t.desc) body.append(el("p", "kb-desc", t.desc));
  const meta = el("div", "kb-meta");
  const d = dueLabel(t);
  if (d) meta.append(el("span", "kb-due" + (d.late ? " late" : ""), "📅 " + d.txt));
  if (t.priority === "high") meta.append(el("span", "kb-prio", "🔥 Alta"));
  if (t.assignee) meta.append(el("span", "kb-who" + (t.assignee === state.me.uid ? " me" : ""), "👤 " + (t.assigneeName || memberName(t.assignee))));
  body.append(meta);
  // no celular não dá para arrastar: menu para mover
  const sel = el("select", "kb-move"); sel.setAttribute("aria-label", "Mover para");
  COLS.forEach(c => { const o = el("option", "", c.label); o.value = c.id; o.selected = (t.status || "todo") === c.id; sel.append(o); });
  sel.onclick = e => e.stopPropagation();
  sel.onchange = () => moveTask(t, sel.value);
  card.append(check, body, sel);
  card.onclick = () => openTask(t);
  card.onkeydown = e => { if (e.key === "Enter") openTask(t); };
  return card;
}

async function moveTask(t, status) {
  try {
    await updateDoc(doc(tasksCol(), t.id), { status, updatedAt: serverTimestamp() });
    sfx(status === "done" ? "success" : "send");
  } catch (e) { console.warn(e); toast("Não foi possível mover a tarefa. Publique as regras novas do Firestore."); }
}

function openTask(t = null) {
  if (!ctx) return;
  const c = { ...ctx, server: myServers().find(x => x.id === ctx.server.id) || ctx.server };
  modal((card, close) => {
    card.classList.add("ws-modal");
    card.append(el("h2", "srv-h", t ? "Editar tarefa" : "Nova tarefa"));
    const title = input("text", t?.title || "", { maxLength: 120, placeholder: "O que precisa ser feito?" });
    const desc = input("textarea", t?.desc || "", { maxLength: 1000, rows: 3, placeholder: "Detalhes (opcional)" });
    const who = el("select");
    who.append(Object.assign(el("option", "", "Ninguém"), { value: "" }));
    [...c.server.members].map(uid => ({ uid, name: c.server.memberNames?.[uid] || "?" }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .forEach(m => { const o = el("option", "", m.uid === state.me.uid ? `${m.name} (eu)` : m.name); o.value = m.uid; who.append(o); });
    who.value = t?.assignee || "";
    const due = input("date", t?.due || "");
    const prio = el("select");
    Object.entries(PRIO).forEach(([k, v]) => { const o = el("option", "", v); o.value = k; prio.append(o); });
    prio.value = t?.priority || "normal";
    const status = el("select");
    COLS.forEach(s => { const o = el("option", "", s.label); o.value = s.id; status.append(o); });
    status.value = t?.status || "todo";
    const grid = el("div", "ws-grid");
    grid.append(field("Responsável", who), field("Prazo", due), field("Prioridade", prio), field("Situação", status));
    card.append(field("Título *", title), field("Descrição", desc), grid);
    if (t) card.append(el("p", "srv-fine", `Criada por ${t.createdByName || "?"}${ms(t.createdAt) ? " em " + new Date(ms(t.createdAt)).toLocaleDateString("pt-BR") : ""}.`));
    const save = button(t ? "Salvar" : "Criar tarefa", "primary", async b => {
      const v = title.value.trim();
      if (!v) { title.focus(); return toast("Dê um título para a tarefa."); }
      b.disabled = true;
      const data = {
        title: v, desc: desc.value.trim(), status: status.value, priority: prio.value, due: due.value || "",
        assignee: who.value, assigneeName: who.value ? (c.server.memberNames?.[who.value] || "") : "", updatedAt: serverTimestamp()
      };
      try {
        if (t) await updateDoc(doc(collection(db, "servers", c.server.id, "channels", c.channel.id, "tasks"), t.id), data);
        else await addDoc(collection(db, "servers", c.server.id, "channels", c.channel.id, "tasks"),
          { ...data, createdBy: state.me.uid, createdByName: state.me.username, createdAt: serverTimestamp() });
        if (data.assignee && data.assignee !== state.me.uid && data.assignee !== t?.assignee) {
          pushActivity([data.assignee], {
            kind: "task", text: `${v} · #${c.channel.name} em ${c.server.name}`,
            link: { type: "channel", serverId: c.server.id, channelId: c.channel.id, tab: "tasks" }
          });
        }
        sfx("success"); close();
      } catch (e) { console.warn(e); b.disabled = false; toast("Não foi possível salvar. Publique as regras novas do Firestore."); }
    });
    const row = el("div", "srv-actions");
    if (t) {
      const del = button("Excluir", "danger", b => confirmTap(b, async () => {
        try { await deleteDoc(doc(collection(db, "servers", c.server.id, "channels", c.channel.id, "tasks"), t.id)); sfx("delete"); close(); }
        catch (e) { console.warn(e); toast("Não foi possível excluir."); }
      }));
      row.append(del);
    }
    row.append(el("span", "grow"), button("Cancelar", "link", close), save);
    card.append(row);
    title.onkeydown = e => { if (e.key === "Enter") save.click(); };
    title.focus();
  });
}

/* ---------- Notas (página compartilhada do canal) ---------- */
// markdown simples e seguro: títulos, listas, caixas de seleção, **negrito**, *itálico*, `código` e links
function inline(text) {
  const frag = document.createDocumentFragment();
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|https?:\/\/[^\s<>"']+)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) frag.append(el("strong", "", t.slice(2, -2)));
    else if (t.startsWith("`")) frag.append(el("code", "", t.slice(1, -1)));
    else if (t.startsWith("*")) frag.append(el("em", "", t.slice(1, -1)));
    else { const a = el("a", "", t); a.href = t; a.target = "_blank"; a.rel = "noopener noreferrer"; frag.append(a); }
    last = m.index + t.length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

function renderMarkdown(text, onToggle) {
  const root = el("div", "md");
  let list = null;
  text.split("\n").forEach((line, i) => {
    let m;
    if ((m = line.match(/^\s*[-*] \[( |x|X)\] (.*)$/))) {
      if (!list || list.tagName !== "UL") { list = el("ul", "md-list"); root.append(list); }
      const li = el("li", "md-check"), cb = input("checkbox"); cb.checked = m[1] !== " ";
      cb.onchange = () => onToggle(i, cb.checked);
      li.append(cb, inline(m[2])); list.append(li); return;
    }
    if ((m = line.match(/^\s*[-*] (.*)$/))) {
      if (!list || list.tagName !== "UL") { list = el("ul", "md-list"); root.append(list); }
      const li = el("li"); li.append(inline(m[1])); list.append(li); return;
    }
    if ((m = line.match(/^\s*\d+\. (.*)$/))) {
      if (!list || list.tagName !== "OL") { list = el("ol", "md-list"); root.append(list); }
      const li = el("li"); li.append(inline(m[1])); list.append(li); return;
    }
    list = null;
    if ((m = line.match(/^(#{1,3}) (.*)$/))) { const h = el("h" + (m[1].length + 1)); h.append(inline(m[2])); root.append(h); return; }
    if (/^---+$/.test(line.trim())) { root.append(el("hr")); return; }
    if (!line.trim()) { root.append(el("div", "md-gap")); return; }
    const p = el("p"); p.append(inline(line)); root.append(p);
  });
  return root;
}

const TEMPLATE = `# Notas do canal

## Objetivo
Escreva aqui o objetivo deste canal.

## Próximos passos
- [ ] Primeira tarefa
- [ ] Segunda tarefa

## Links úteis
- https://exemplo.com
`;

function renderNotes(remote = false) {
  const box = $("ws-notes");
  if (editing) {
    // alguém salvou enquanto eu edito: avisa sem apagar meu texto
    if (remote && note && note.by !== state.me.uid) $("ws-note-warn")?.classList.remove("hidden");
    if (remote) return;
  }
  box.replaceChildren();
  const top = el("div", "ws-top");
  const title = el("div", "ws-title"); title.innerHTML = svg("note") + "<b>Notas</b>";
  top.append(title);
  if (note?.at) top.append(el("small", "ws-count", `editado por ${note.byName || "?"} · ${dayLabel(new Date(ms(note.at)))} ${hhmm(new Date(ms(note.at)))}`));
  top.append(el("span", "grow"));
  box.append(top);

  if (!editing) {
    top.append(button(note?.text ? "Editar" : "Começar a escrever", "primary", () => { editing = true; dirty = false; renderNotes(); }));
    if (!note?.text) {
      const e = el("div", "ws-blank");
      e.innerHTML = `<div class="ws-blank-ico">📝</div><b>Uma página para o canal todo</b><p>Use para atas de reunião, combinados, links e listas de verificação. Todo mundo do servidor pode editar.</p>`;
      box.append(e);
      return;
    }
    const lines = note.text.split("\n");
    const page = renderMarkdown(note.text, async (i, on) => {
      lines[i] = lines[i].replace(/\[( |x|X)\]/, on ? "[x]" : "[ ]");
      await saveNote(lines.join("\n"), true);
    });
    page.classList.add("ws-page");
    box.append(page);
    return;
  }

  const warn = el("div", "ws-warn hidden", "Outra pessoa salvou as notas enquanto você editava. Ao salvar, sua versão substitui a dela.");
  warn.id = "ws-note-warn";
  const ta = input("textarea", note?.text || TEMPLATE, { maxLength: MAX_NOTE, className: "ws-editor", spellcheck: true });
  ta.oninput = () => { dirty = true; count.textContent = `${ta.value.length}/${MAX_NOTE}`; };
  ta.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save.click(); } };
  const count = el("small", "ws-count", `${ta.value.length}/${MAX_NOTE}`);
  const help = el("small", "ws-help", "Dica: # título, - lista, - [ ] caixa de seleção, **negrito**, *itálico*, `código`. Ctrl+S salva.");
  const save = button("Salvar", "primary", async b => {
    b.disabled = true;
    if (await saveNote(ta.value)) { editing = false; dirty = false; renderNotes(); }
    else b.disabled = false;
  });
  top.append(count, button("Cancelar", "link", () => {
    if (dirty && !confirm("Descartar as alterações?")) return;
    editing = false; dirty = false; renderNotes();
  }), save);
  box.append(warn, ta, help);
  ta.focus();
}

async function saveNote(text, quiet = false) {
  try {
    await setDoc(noteRef(), { text: text.slice(0, MAX_NOTE), by: state.me.uid, byName: state.me.username, at: serverTimestamp() });
    if (!quiet) { sfx("success"); toast("Notas salvas."); }
    return true;
  } catch (e) { console.warn(e); toast("Não foi possível salvar as notas. Publique as regras novas do Firestore."); return false; }
}

export const openChannelTab = id => { if (ctx) setTab(id); };

export function initWorkspace() {
  document.addEventListener("channelchange", e => onChannel(e.detail.server, e.detail.channel));
  addEventListener("beforeunload", e => { if (editing && dirty) { e.preventDefault(); e.returnValue = ""; } });
}
