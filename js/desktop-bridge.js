// Integração com o app Desktop (Electron). No navegador não faz nada.
import { $ } from "./utils.js";
import { openCalendar } from "./calendar.js";
import { openDiscover } from "./discover.js";
import { openPalette } from "./palette.js";
import { toggleActivity } from "./inbox.js";

export function initDesktop() {
  const d = window.papoDesktop;
  if (!d) return;
  document.documentElement.classList.add("is-desktop", "os-" + (d.platform || "other"));
  // comandos vindos do menu da bandeja / atalhos globais
  d.onCommand?.(cmd => {
    if (!$("app") || $("app").classList.contains("hidden")) return;
    if (cmd === "calendar") openCalendar();
    else if (cmd === "discover") openDiscover();
    else if (cmd === "search") openPalette();
    else if (cmd === "activity") setTimeout(toggleActivity, 0);
    else if (cmd === "settings") $("open-settings").click();
  });
}
