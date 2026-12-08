/* ==========================================================
   Calendário e Reuniões (inspirado no Calendário do Teams)

   meetings/{id}
     title, desc, start (Timestamp), minutes, owner, ownerName,
     members[] (uids, inclui o dono), memberNames{uid:nome},
     rsvp{uid: "yes" | "no" | "maybe"}, createdAt
   meetings/{id}/calls/main/...   sala de vídeo da reunião (ver groupcall.js)
   ========================================================== */
import { db } from "./firebase.js";
import { collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, Timestamp, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast, hhmm, confirmTap, avatar } from "./utils.js";
import { state } from "./state.js";
import { showView } from "./nav.js";
import { sfx } from "./sound.js";
import { notify } from "./notify.js";
import { friendList } from "./friends.js";
import { joinMeetingRoom } from "./groupcall.js";
import { pushActivity } from "./inbox.js";
import { el, svg, button, iconBtn, modal, field, input, ms, pad, isoDay, focusMain, store } from "./ui.js";

const EARLY_MS = 10 * 60000;        // dá para entrar 10 min antes
const REMIND_MS = 5 * 60000;         // lembrete 5 min antes
const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

let meetings = [], unsub = null, ticker = null;
let cursor = new Date(); cursor.setDate(1);
let selected = isoDay(new Date());
let focusId = null;
const reminded = new Set(store.json("papo-reminded", []));

const startOf = m => ms(m.start) ?? 0;
const endOf = m => startOf(m) + (m.minutes || 30) * 60000;
const isLive = m => Date.now() >= startOf(m) - EARLY_MS && Date.now() <= endOf(m);
const dayKey = m => isoDay(new Date(startOf(m)));

/* ---------- tela ---------- */
function shell() {
  const v = $("view-calendar");
  if (v.dataset.ready) return;
  v.dataset.ready = "1";
  const head = el("header", "head cal-head");
  const back = el("button", "back", "Voltar"); back.type = "button"; back.onclick = () => $("app").classList.remove("chatting");
  const t = el("span", "head-title"); t.innerHTML = svg("calendar") + "<b>Calendário</b>";
  head.append(back, t, el("span", "grow"),
    button("Reunir agora", "", () => meetNow()),
    button("+ Nova reunião", "primary", () => openEditor()));
  const cols = el("div", "cal-cols");
  const left = el("div", "cal-left"); left.id = "cal-left";
  const right = el("div", "cal-right"); right.id = "cal-right";
  cols.append(left, right);
  v.append(head, cols);
}

function render() {
  if (!$("view-calendar").dataset.ready) return;
  renderMonth();
  renderAgenda();
}

function renderMonth() {
  const box = $("cal-left");
  box.replaceChildren();
  const nav = el("div", "cal-nav");
  const label = cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  nav.append(iconBtn("left", "Mês anterior", "", () => { cursor.setMonth(cursor.getMonth() - 1); renderMonth(); }),
    el("b", "", label[0].toUpperCase() + label.slice(1)),
    iconBtn("right", "Próximo mês", "", () => { cursor.setMonth(cursor.getMonth() + 1); renderMonth(); }));
  box.append(nav);
  const grid = el("div", "cal-grid");
  WEEK.forEach(d => grid.append(el("span", "cal-wd", d)));
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startDay = new Date(first); startDay.setDate(1 - first.getDay());
  const count = new Map();
  meetings.forEach(m => count.set(dayKey(m), (count.get(dayKey(m)) || 0) + 1));
  const today = isoDay(new Date());
  for (let i = 0; i < 42; i++) {
    const d = new Date(startDay); d.setDate(startDay.getDate() + i);
    const k = isoDay(d);
    const b = el("button", "cal-day"); b.type = "button";
    if (d.getMonth() !== cursor.getMonth()) b.classList.add("out");
    if (k === today) b.classList.add("today");
    if (k === selected) b.classList.add("on");
    b.append(el("span", "", String(d.getDate())));
    const n = count.get(k);
    if (n) { const dots = el("i", "cal-dots"); dots.textContent = "•".repeat(Math.min(n, 3)); b.append(dots); b.title = `${n} reunião(ões)`; }
    b.onclick = () => { selected = k; render(); };
    grid.append(b);
  }
  box.append(grid);
  const todayBtn = button("Hoje", "link", () => { cursor = new Date(); cursor.setDate(1); selected = today; render(); });
  todayBtn.classList.add("cal-today");
  box.append(todayBtn);

  // próximas reuniões
  const up = meetings.filter(m => endOf(m) >= Date.now()).sort((a, b) => startOf(a) - startOf(b)).slice(0, 5);
  const sec = el("div", "cal-up");
  sec.append(el("h3", "", "Próximas"));
  if (!up.length) sec.append(el("div", "empty", "Nenhuma reunião marcada."));
  up.forEach(m => {
    const r = el("button", "cal-up-row" + (isLive(m) ? " live" : "")); r.type = "button";
    const d = new Date(startOf(m));
    r.append(el("b", "", m.title), el("small", "", `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" })} · ${hhmm(d)}`));
    r.onclick = () => { selected = isoDay(d); cursor = new Date(d); cursor.setDate(1); focusId = m.id; render(); };
    sec.append(r);
  });
  box.append(sec);
}

function renderAgenda() {
  const box = $("cal-right");
  box.replaceChildren();
  const d = new Date(selected + "T12:00:00");
  const t = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const head = el("div", "cal-agenda-head");
  head.append(el("h2", "", t[0].toUpperCase() + t.slice(1)), button("+ Marcar neste dia", "", () => openEditor(null, selected)));
  box.append(head);
  const list = meetings.filter(m => dayKey(m) === selected).sort((a, b) => startOf(a) - startOf(b));
  if (!list.length) {
    const e = el("div", "ws-blank");
    e.innerHTML = `<div class="ws-blank-ico">📅</div><b>Dia livre</b><p>Marque uma reunião com seus amigos. Todo mundo recebe o convite e um lembrete 5 minutos antes.</p>`;
    box.append(e);
  }
  // linha do tempo do dia
  for (const m of list) box.append(meetingCard(m));
  if (focusId) {
    const c = box.querySelector(`[data-id="${focusId}"]`);
    if (c) { c.scrollIntoView({ block: "center" }); c.classList.add("flash"); }
    focusId = null;
  }
}

function meetingCard(m) {
  const c = el("article", "meet" + (isLive(m) ? " live" : "") + (endOf(m) < Date.now() ? " past" : ""));
  c.dataset.id = m.id;
  const s = new Date(startOf(m)), e = new Date(endOf(m));
  const time = el("div", "meet-time"); time.append(el("b", "", hhmm(s)), el("small", "", hhmm(e)));
  const body = el("div", "meet-body");
  const title = el("h3", "", m.title);
  if (isLive(m)) title.append(el("span", "meet-live", Date.now() >= startOf(m) ? "AGORA" : "EM BREVE"));
  body.append(title);
  if (m.desc) body.append(el("p", "meet-desc", m.desc));
  const ppl = el("div", "meet-ppl");
  (m.members || []).slice(0, 8).forEach(uid => {
    const name = m.memberNames?.[uid] || "?";
    const a = el("span", "avatar sm"); avatar(a, name); a.title = name + (m.rsvp?.[uid] === "yes" ? " · vai" : m.rsvp?.[uid] === "no" ? " · não vai" : "");
    if (m.rsvp?.[uid]) a.dataset.rsvp = m.rsvp[uid];
    ppl.append(a);
  });
  if ((m.members || []).length > 8) ppl.append(el("small", "", `+${m.members.length - 8}`));
  ppl.append(el("small", "meet-org", "Organizado por " + (m.owner === state.me.uid ? "você" : m.ownerName)));
  body.append(ppl);
  const acts = el("div", "meet-acts");
  if (endOf(m) >= Date.now()) {
    const join = button(isLive(m) ? "Entrar" : "Entrar (abre 10 min antes)", isLive(m) ? "primary" : "", () => joinMeeting(m));
    join.disabled = !isLive(m);
    join.prepend(Object.assign(el("span"), { innerHTML: svg("video") }));
    acts.append(join);
    if (m.owner !== state.me.uid) {
      const my = m.rsvp?.[state.me.uid];
      [["yes", "✔ Vou"], ["maybe", "Talvez"], ["no", "✖ Não vou"]].forEach(([k, label]) => {
        const b = button(label, "rsvp" + (my === k ? " on" : ""), () => updateDoc(doc(db, "meetings", m.id), { [`rsvp.${state.me.uid}`]: k }).catch(console.warn));
        acts.append(b);
      });
    }
  }
  acts.append(el("span", "grow"));
  acts.append(iconBtn("download", "Baixar convite (.ics) para Outlook/Google Agenda", "", () => downloadIcs(m)));
  acts.append(iconBtn("share", "Copiar convite", "", () => copyInvite(m)));
  if (m.owner === state.me.uid) {
    acts.append(button("Editar", "link", () => openEditor(m)));
    acts.append(button("Cancelar reunião", "link danger-link", b => confirmTap(b, () => deleteDoc(doc(db, "meetings", m.id)).then(() => sfx("delete")).catch(e2 => { console.warn(e2); toast("Não foi possível cancelar."); }))));
  } else {
    acts.append(button("Sair", "link", b => confirmTap(b, () => leaveMeeting(m))));
  }
  body.append(acts);
  c.append(time, body);
  return c;
}

/* ---------- criar / editar ---------- */
function openEditor(m = null, day = null) {
  const friends = friendList().sort((a, b) => a.username.localeCompare(b.username, "pt-BR"));
  modal((card, close) => {
    card.classList.add("ws-modal");
    card.append(el("h2", "srv-h", m ? "Editar reunião" : "Nova reunião"));
    const now = new Date(); now.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0);
    const s = m ? new Date(startOf(m)) : (day ? new Date(day + "T" + pad(now.getHours()) + ":" + pad(now.getMinutes())) : now);
    const title = input("text", m?.title || "", { maxLength: 100, placeholder: "Ex.: Alinhamento semanal" });
    const date = input("date", isoDay(s));
    const time = input("time", `${pad(s.getHours())}:${pad(s.getMinutes())}`);
    const dur = el("select");
    [15, 30, 45, 60, 90, 120, 180].forEach(n => { const o = el("option", "", n < 60 ? `${n} min` : `${n / 60} h`.replace(".5", ",5")); o.value = n; dur.append(o); });
    dur.value = String(m?.minutes || 30);
    const desc = input("textarea", m?.desc || "", { maxLength: 1000, rows: 3, placeholder: "Pauta, links, o que levar…" });
    const grid = el("div", "ws-grid three");
    grid.append(field("Data", date), field("Início", time), field("Duração", dur));
    card.append(field("Título *", title), grid, field("Pauta", desc));

    const pick = el("div", "meet-pick");
    const chosen = new Set((m?.members || []).filter(u => u !== state.me.uid));
    pick.append(el("h4", "", "Convidados"));
    if (!friends.length) pick.append(el("div", "empty", "Adicione amigos para convidá-los."));
    const filter = input("search", "", { placeholder: "Buscar amigo" });
    if (friends.length > 6) pick.append(filter);
    const rows = el("div", "meet-pick-list");
    friends.forEach(f => {
      const l = el("label", "check meet-person"); const cb = input("checkbox"); cb.checked = chosen.has(f.uid);
      cb.onchange = () => cb.checked ? chosen.add(f.uid) : chosen.delete(f.uid);
      const a = el("span", "avatar sm"); avatar(a, f.username);
      l.append(cb, a, f.username); l.dataset.name = f.username.toLowerCase();
      rows.append(l);
    });
    filter.oninput = () => rows.querySelectorAll(".meet-person").forEach(r => r.classList.toggle("hidden", !r.dataset.name.includes(filter.value.toLowerCase())));
    pick.append(rows);
    card.append(pick);

    const save = button(m ? "Salvar" : "Marcar reunião", "primary", async b => {
      const v = title.value.trim();
      if (!v) { title.focus(); return toast("Dê um título para a reunião."); }
      const when = new Date(`${date.value}T${time.value || "00:00"}`);
      if (isNaN(when)) return toast("Data ou horário inválido.");
      if (!m && when.getTime() + (+dur.value) * 60000 < Date.now()) return toast("Esse horário já passou.");
      b.disabled = true;
      const members = [state.me.uid, ...chosen];
      const memberNames = { [state.me.uid]: state.me.username };
      friends.forEach(f => { if (chosen.has(f.uid)) memberNames[f.uid] = f.username; });
      (m?.members || []).forEach(u => { if (chosen.has(u) && !memberNames[u]) memberNames[u] = m.memberNames?.[u] || "?"; });
      const data = { title: v, desc: desc.value.trim(), start: Timestamp.fromDate(when), minutes: +dur.value, members, memberNames };
      try {
        let id = m?.id;
        if (m) await updateDoc(doc(db, "meetings", m.id), data);
        else id = (await addDoc(collection(db, "meetings"), { ...data, owner: state.me.uid, ownerName: state.me.username, rsvp: { [state.me.uid]: "yes" }, createdAt: serverTimestamp() })).id;
        const fresh = [...chosen].filter(u => !(m?.members || []).includes(u));
        const label = `${v} · ${when.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" })} às ${hhmm(when)}`;
        pushActivity(fresh, { kind: "meeting", text: label, link: { type: "meeting", id } });
        sfx("success"); close();
        selected = isoDay(when); cursor = new Date(when); cursor.setDate(1); focusId = id; render();
      } catch (e) { console.warn(e); b.disabled = false; toast("Não foi possível salvar. Publique as regras novas do Firestore."); }
    });
    const row = el("div", "srv-actions"); row.append(button("Cancelar", "link", close), save);
    card.append(row);
    title.focus();
  });
}

async function meetNow() {
  const friends = friendList();
  if (!friends.length) return toast("Adicione amigos para reunir.");
  openEditor();
  // preenche: agora, 30 min
  setTimeout(() => {
    const c = document.querySelector(".srv-modal:last-of-type");
    if (!c) return;
    const n = new Date();
    c.querySelector('input[type="text"]').value = `Reunião de ${state.me.username}`;
    c.querySelector('input[type="date"]').value = isoDay(n);
    c.querySelector('input[type="time"]').value = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
  }, 0);
}

async function leaveMeeting(m) {
  const members = (m.members || []).filter(u => u !== state.me.uid);
  try { await updateDoc(doc(db, "meetings", m.id), { members }); sfx("delete"); }
  catch (e) { console.warn(e); toast("Não foi possível sair."); }
}

function joinMeeting(m, video = true) {
  if (!isLive(m)) return toast("A sala abre 10 minutos antes do início.");
  joinMeetingRoom(m, video);
}

/* ---------- convites ---------- */
function icsDate(t) {
  const d = new Date(t);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
}
const icsEsc = s => String(s || "").replace(/[\\;,]/g, c => "\\" + c).replace(/\n/g, "\\n");
function downloadIcs(m) {
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Papo//Calendario//PT", "BEGIN:VEVENT",
    `UID:${m.id}@papo`, `DTSTAMP:${icsDate(Date.now())}`, `DTSTART:${icsDate(startOf(m))}`, `DTEND:${icsDate(endOf(m))}`,
    `SUMMARY:${icsEsc(m.title)}`, `DESCRIPTION:${icsEsc((m.desc ? m.desc + "\n\n" : "") + "Entre pelo app Papo › Calendário.")}`,
    `ORGANIZER;CN=${icsEsc(m.ownerName)}:MAILTO:noreply@papo.app`,
    "BEGIN:VALARM", "TRIGGER:-PT5M", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(m.title)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"
  ].join("\r\n");
  const a = el("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = (m.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "reuniao") + ".ics";
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function copyInvite(m) {
  const d = new Date(startOf(m));
  const text = `📅 ${m.title}\n${d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}, ${hhmm(d)}–${hhmm(new Date(endOf(m)))}\n${m.desc ? m.desc + "\n" : ""}Entre pelo Papo › Calendário.`;
  try { await navigator.clipboard.writeText(text); toast("Convite copiado."); } catch (e) { toast("Não foi possível copiar."); }
}

/* ---------- lembretes ---------- */
function checkReminders() {
  const now = Date.now();
  for (const m of meetings) {
    const t = startOf(m);
    if (t - now <= REMIND_MS && t - now > -60000 && !reminded.has(m.id + ":" + t)) {
      reminded.add(m.id + ":" + t);
      store.setJson("papo-reminded", [...reminded].slice(-100));
      notify("📅 " + m.title, t > now ? `Começa às ${hhmm(new Date(t))}. Toque para entrar.` : "Começou agora.");
      toast(`📅 ${m.title} começa às ${hhmm(new Date(t))}. Abra o Calendário para entrar.`, 8000);
    }
  }
  paintRail();
  if (!$("view-calendar").classList.contains("hidden")) render();
}

function paintRail() {
  const b = $("cal-badge");
  const live = meetings.filter(isLive).length;
  if (b) { b.textContent = live ? "●" : ""; b.classList.toggle("hidden", !live); }
  $("rail-calendar")?.classList.toggle("calling", !!live);
}

/* ---------- navegação / ciclo de vida ---------- */
export function openCalendar(id) {
  shell();
  if (id) {
    const m = meetings.find(x => x.id === id);
    if (m) { const d = new Date(startOf(m)); selected = isoDay(d); cursor = new Date(d); cursor.setDate(1); focusId = id; }
  }
  showView("calendar");
  focusMain();
  render();
}

export const upcomingMeetings = () => meetings.filter(m => endOf(m) >= Date.now()).sort((a, b) => startOf(a) - startOf(b));

export function initCalendar() {
  $("rail-calendar").onclick = () => openCalendar();
  document.addEventListener("papo:navigate", e => { if (e.detail?.type === "meeting") openCalendar(e.detail.id); });
  document.addEventListener("viewchange", () => $("rail-calendar").classList.toggle("on", !$("view-calendar").classList.contains("hidden")));
}

export function startCalendar() {
  stopCalendar();
  const q = query(collection(db, "meetings"), where("members", "array-contains", state.me.uid));
  unsub = onSnapshot(q, snap => {
    meetings = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))
      // reuniões terminadas há mais de 60 dias não aparecem
      .filter(m => endOf(m) > Date.now() - 60 * 86400000);
    render(); paintRail();
  }, e => console.warn("Reuniões (publique as regras novas do Firestore):", e));
  ticker = setInterval(checkReminders, 20000);
}

export function stopCalendar() {
  if (unsub) unsub(); unsub = null;
  clearInterval(ticker); meetings = []; paintRail();
}
