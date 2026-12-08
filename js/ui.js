/* ==========================================================
   Pequenos utilitários de interface usados pelos módulos novos
   (calendário, tarefas, notas, atividade, descobrir, busca rápida).
   ========================================================== */
export const FS = "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
};

export const ICONS = {
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z"/>',
  tasks: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  video: '<path d="m22 8-6 4 6 4V8z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'
};
export const svg = (name, cls = "") =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

export function iconBtn(name, label, cls, fn) {
  const b = el("button", "icon " + (cls || ""));
  b.type = "button"; b.title = label; b.setAttribute("aria-label", label);
  b.innerHTML = svg(name);
  if (fn) b.onclick = e => { e.stopPropagation(); fn(e, b); };
  return b;
}

export function button(text, cls, fn) {
  const b = el("button", cls || "", text);
  b.type = "button";
  if (fn) b.onclick = e => { e.stopPropagation(); fn(b, e); };
  return b;
}

// janela simples (mesmo visual das janelas de servidor)
export function modal(build, extraCls = "") {
  const wrap = el("div", "modal srv-modal " + extraCls), card = el("div", "modal-card srv-card");
  wrap.append(card);
  const onKey = e => { if (e.key === "Escape") close(); };
  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
  wrap.addEventListener("mousedown", e => { if (e.target === wrap) close(); });
  document.addEventListener("keydown", onKey);
  document.body.append(wrap);
  const x = iconBtn("close", "Fechar", "srv-x", close);
  card.append(x);
  build(card, close);
  return close;
}

export const field = (label, input) => { const l = el("label", "srv-field", label); l.append(input); return l; };
export function input(type, value = "", attrs = {}) {
  const i = el(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") i.type = type;
  i.value = value;
  Object.assign(i, attrs);
  return i;
}

export const store = {
  get: (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignora */ } },
  json: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
  setJson: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignora */ } }
};

export const ms = v => v?.toMillis?.() ?? (v instanceof Date ? v.getTime() : null);
export const pad = n => String(n).padStart(2, "0");
export const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "há 5 min", "há 2 h", "ontem"...
export function ago(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 172800) return "ontem";
  return new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

// abre a área principal no celular (onde a barra lateral e a tela não aparecem juntas)
export const focusMain = () => document.getElementById("app").classList.add("chatting");

// app de desktop (Electron) expõe window.papoDesktop pelo preload
export const desktop = () => window.papoDesktop || null;
