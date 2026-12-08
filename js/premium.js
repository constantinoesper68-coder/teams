/* ==========================================================
   Papo Premium: Backup na nuvem (recurso futuro, pago)
   Por enquanto só mostra o que vai ter e guarda quem quer ser avisado:
   users/{uid}.premiumWaitlist = data em que entrou na lista.
   Nenhum pagamento é feito aqui.
   ========================================================== */
import { db } from "./firebase.js";
import { doc, getDoc, updateDoc, deleteField, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast, closeModal } from "./utils.js";
import { state } from "./state.js";
import { sfx } from "./sound.js";
import { el, button, modal } from "./ui.js";

const FREE = [
  "Conversas, grupos e servidores",
  "Chamadas de voz e vídeo",
  "Calendário, tarefas e notas",
  "Mensagens guardadas no aparelho e no servidor do Papo"
];
const PREMIUM = [
  "☁️ Backup automático de conversas, fotos e áudios",
  "🔁 Restaurar tudo em um aparelho novo",
  "📦 Exportar conversas (PDF / arquivo)",
  "🕓 Histórico sem limite de mensagens",
  "🔒 Backup criptografado",
  "⭐ Insígnia Premium no perfil"
];

function openPremium() {
  closeModal("settings");
  modal(async (card, close) => {
    card.classList.add("pm-modal");
    const hero = el("div", "pm-hero");
    hero.append(el("div", "pm-hero-ico", "☁️"), el("h2", "", "Papo Premium"), el("span", "pm-soon big", "EM BREVE"),
      el("p", "", "Backup na nuvem para você nunca perder uma conversa. Estamos preparando: entre na lista e avisamos quando abrir."));
    const plans = el("div", "pm-plans");
    const plan = (title, price, items, hl) => {
      const p = el("div", "pm-plan" + (hl ? " hl" : ""));
      p.append(el("b", "pm-name", title), el("span", "pm-price", price));
      const ul = el("ul"); items.forEach(i => ul.append(el("li", "", i)));
      p.append(ul);
      return p;
    };
    plans.append(plan("Grátis", "R$ 0", FREE, false), plan("Premium", "Preço a definir", PREMIUM, true));
    const status = el("p", "pm-status");
    const join = button("Quero ser avisado(a)", "primary wide", async b => {
      b.disabled = true;
      try {
        await updateDoc(doc(db, "users", state.me.uid), { premiumWaitlist: serverTimestamp() });
        sfx("success"); paint(true);
      } catch (e) { console.warn(e); toast("Não foi possível entrar na lista agora."); b.disabled = false; }
    });
    const leave = button("Sair da lista", "link", async () => {
      try { await updateDoc(doc(db, "users", state.me.uid), { premiumWaitlist: deleteField() }); paint(false); }
      catch (e) { console.warn(e); }
    });
    const paint = on => {
      join.classList.toggle("hidden", on); leave.classList.toggle("hidden", !on);
      status.textContent = on ? "✅ Você está na lista. Vamos te avisar pela Atividade quando o Premium abrir." : "Sem compromisso: ninguém vai te cobrar nada agora.";
    };
    card.append(hero, plans, status, join, leave, el("p", "srv-fine", "O pagamento ainda não está disponível. Quando estiver, você escolhe se quer assinar."));
    paint(false);
    try { paint(!!(await getDoc(doc(db, "users", state.me.uid))).data()?.premiumWaitlist); } catch (e) { /* ignora */ }
  });
}

export function initPremium() {
  $("open-premium").onclick = openPremium;
}
