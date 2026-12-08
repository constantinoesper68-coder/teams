/* ==========================================================
   Central de Atividade (inspirada no feed "Atividade" do Teams)

   activity/{id}
     to, from, fromName, kind: "mention" | "meeting" | "task" | "note",
     text, link: { type: "channel", serverId, channelId, tab? } | { type: "meeting", id },
     read: bool, at
   Quem cria é sempre o remetente (from == eu). Só o destinatário lê, marca como lida e apaga.
   ========================================================== */
import { db } from "./firebase.js";
import { collection, query, where, limit, onSnapshot, writeBatch, doc, updateDoc, deleteDoc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast } from "./utils.js";
import { state } from "./state.js";
import { notify } from "./notify.js";
import { el, svg, iconBtn, button, ms, ago, desktop } from "./ui.js";

const KIND = {
  mention: { ico: "💬", label: "mencionou você" },
  meeting: { ico: "📅", label: "convidou você para uma reunião" },
  task: { ico: "✅", label: "atribuiu uma tarefa a você" },
  note: { ico: "📝", label: "editou as notas" },
  news: { ico: "📰", label: "compartilhou uma notícia" },
  duel: { ico: "⚔️", label: "desafiou você em Idiomas" }
};

let items = [], unsub = null, first = true, open = false;
const seen = new Set();

export const unreadCount = () => items.filter(i => !i.read).length;

/** Envia um item de atividade para cada pessoa da lista (menos eu). */
export async function pushActivity(uids, { kind, text, link }) {
  const me = state.me;
  const to = [...new Set(uids)].filter(u => u && u !== me.uid).slice(0, 100);
  if (!to.length) return;
  const batch = writeBatch(db);
  for (const uid of to) {
    batch.set(doc(collection(db, "activity")), {
      to: uid, from: me.uid, fromName: me.username, kind, text: String(text || "").slice(0, 300),
      link: link || null, read: false, at: serverTimestamp()
    });
  }
  try { await batch.commit(); }
  catch (e) { console.warn("Atividade:", e); }
}

export const navigate = link => link && document.dispatchEvent(new CustomEvent("papo:navigate", { detail: link }));

function paintBadge() {
  const n = unreadCount(), b = $("act-badge");
  if (b) { b.textContent = n > 99 ? "99+" : n || ""; b.classList.toggle("hidden", !n); }
  desktop()?.setActivityCount?.(n);
  if (open) renderPanel();
}

function renderPanel() {
  let pop = $("act-pop");
  if (!pop) {
    pop = el("div", "act-pop"); pop.id = "act-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Atividade");
    pop.onclick = e => e.stopPropagation();
    document.body.append(pop);
  }
  pop.replaceChildren();
  const head = el("div", "act-head");
  head.append(el("b", "", "Atividade"));
  const tools = el("div", "act-tools");
  if (unreadCount()) tools.append(button("Marcar tudo como lido", "link", markAll));
  tools.append(iconBtn("close", "Fechar", "", closePanel));
  head.append(tools);
  pop.append(head);
  const list = el("div", "act-list");
  if (!items.length) {
    const e = el("div", "act-empty");
    e.innerHTML = `<div class="act-empty-ico">${svg("bell")}</div><b>Tudo em dia!</b><p>Quando alguém mencionar você, marcar uma reunião ou te passar uma tarefa, aparece aqui.</p>`;
    list.append(e);
  }
  for (const it of items) {
    const k = KIND[it.kind] || { ico: "🔔", label: "" };
    const row = el("button", "act-item" + (it.read ? "" : " unread")); row.type = "button";
    const ico = el("span", "act-ico", k.ico);
    const body = el("span", "act-body");
    const t = el("span", "act-title"); t.append(el("b", "", it.fromName || "Alguém"), " " + k.label);
    body.append(t);
    if (it.text) body.append(el("span", "act-text", it.text));
    body.append(el("small", "act-when", ago(ms(it.at) ?? Date.now())));
    const del = iconBtn("trash", "Remover", "act-del", () => deleteDoc(doc(db, "activity", it.id)).catch(console.warn));
    row.append(ico, body, del);
    row.onclick = () => {
      if (!it.read) updateDoc(doc(db, "activity", it.id), { read: true }).catch(console.warn);
      closePanel();
      navigate(it.link);
    };
    list.append(row);
  }
  pop.append(list);
  const r = $("rail-activity").getBoundingClientRect();
  pop.style.top = Math.max(8, Math.min(r.top, innerHeight - 460)) + "px";
  pop.style.left = (r.right + 10) + "px";
}

function markAll() {
  const batch = writeBatch(db);
  items.filter(i => !i.read).slice(0, 400).forEach(i => batch.update(doc(db, "activity", i.id), { read: true }));
  batch.commit().catch(e => { console.warn(e); toast("Não foi possível marcar como lido."); });
}

function closePanel() { open = false; $("act-pop")?.remove(); $("rail-activity").classList.remove("on"); }
export function toggleActivity() {
  if (open) return closePanel();
  open = true; $("rail-activity").classList.add("on");
  renderPanel();
}

export function initInbox() {
  $("rail-activity").onclick = e => { e.stopPropagation(); toggleActivity(); };
  document.addEventListener("click", () => { if (open) closePanel(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && open) closePanel(); });
}

export function startInbox() {
  stopInbox();
  first = true;
  const q = query(collection(db, "activity"), where("to", "==", state.me.uid), limit(200));
  unsub = onSnapshot(q, snap => {
    items = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))
      .sort((a, b) => (ms(b.at) ?? 0) - (ms(a.at) ?? 0));
    for (const it of items) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      if (!first && !it.read) {
        const k = KIND[it.kind];
        notify(`${it.fromName} ${k?.label || ""}`.trim(), it.text || "");
        if (!document.hidden) toast(`${k?.ico || "🔔"} ${it.fromName} ${k?.label || ""}`);
      }
    }
    first = false;
    paintBadge();
  }, e => console.warn("Atividade (publique as regras novas do Firestore):", e));
}

export function stopInbox() {
  if (unsub) unsub(); unsub = null;
  items = []; seen.clear(); closePanel(); paintBadge();
}
