/* ==========================================================
   Idioma e tradução
   - Idioma preferido (para onde traduzir) e idioma em que eu falo (legendas)
   - translate(): usa o tradutor embutido do Chrome (no aparelho, grátis e
     privado) quando existe; senão usa o MyMemory (serviço público gratuito,
     sem chave, com limite diário de caracteres).
   ========================================================== */
import { store } from "./ui.js";
import { isIOS } from "./utils.js";

export const LANGS = [
  ["pt", "Português", "pt-BR"], ["en", "English", "en-US"], ["es", "Español", "es-ES"], ["fr", "Français", "fr-FR"],
  ["de", "Deutsch", "de-DE"], ["it", "Italiano", "it-IT"], ["ja", "日本語", "ja-JP"], ["ko", "한국어", "ko-KR"],
  ["zh", "中文", "zh-CN"], ["ru", "Русский", "ru-RU"], ["ar", "العربية", "ar-SA"], ["hi", "हिन्दी", "hi-IN"],
  ["tr", "Türkçe", "tr-TR"], ["nl", "Nederlands", "nl-NL"], ["pl", "Polski", "pl-PL"], ["uk", "Українська", "uk-UA"]
];
export const langName = code => LANGS.find(l => l[0] === code)?.[1] || code;
export const speechTag = code => LANGS.find(l => l[0] === code)?.[2] || code;

export const langPrefs = {
  get target() { return store.get("papo-lang-target", (navigator.language || "pt").slice(0, 2)); },
  set target(v) { store.set("papo-lang-target", v); },
  get spoken() { return store.get("papo-lang-spoken", (navigator.language || "pt").slice(0, 2)); },
  set spoken(v) { store.set("papo-lang-spoken", v); },
  get autoCaptions() { return store.get("papo-cc-translate", "1") === "1"; },
  set autoCaptions(v) { store.set("papo-cc-translate", v ? "1" : "0"); }
};

const cache = new Map();          // "de>para:texto" -> tradução
const translators = new Map();    // "de>para" -> tradutor do Chrome
let detector = null;

async function detect(text) {
  try {
    if (!("LanguageDetector" in self)) return null;
    detector ||= await self.LanguageDetector.create();
    const [best] = await detector.detect(text);
    return best && best.confidence > 0.5 ? best.detectedLanguage.slice(0, 2) : null;
  } catch (e) { return null; }
}

async function chromeTranslate(text, from, to) {
  if (!("Translator" in self) || !from) return null;
  try {
    const key = from + ">" + to;
    if (!translators.has(key)) {
      const ok = await self.Translator.availability({ sourceLanguage: from, targetLanguage: to });
      if (ok === "unavailable") return null;
      translators.set(key, self.Translator.create({ sourceLanguage: from, targetLanguage: to }));
    }
    return await (await translators.get(key)).translate(text);
  } catch (e) { return null; }
}

async function myMemory(text, from, to) {
  const q = text.slice(0, 500);    // limite por pedido do serviço gratuito
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${from || "autodetect"}|${to}`;
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (j.responseStatus && +j.responseStatus !== 200) throw new Error(j.responseDetails || "limite");
    return j.responseData?.translatedText || null;
  } finally { clearTimeout(t); }
}

/**
 * Traduz um texto para o idioma escolhido (ou "to").
 * Devolve { text, from } ou null se já está no idioma de destino.
 */
export async function translate(text, { to = langPrefs.target, from = null } = {}) {
  text = String(text || "").trim();
  if (!text) return null;
  from = from || await detect(text);
  if (from && from === to) return null;
  const key = `${from || "?"}>${to}:${text}`;
  if (cache.has(key)) return cache.get(key);
  const out = await chromeTranslate(text, from, to) || await myMemory(text, from, to);
  const res = out && out.trim() !== text ? { text: out, from } : null;
  cache.set(key, res);
  return res;
}

/** Botão "Traduzir" que mostra a tradução logo abaixo de um elemento. */
export function translateButton(getText, mount, cls = "tr-btn") {
  const b = document.createElement("button");
  b.type = "button"; b.className = cls; b.textContent = "🌐 Traduzir";
  b.title = "Traduzir para " + langName(langPrefs.target);
  let shown = null;
  b.onclick = async e => {
    e.stopPropagation();
    if (shown) { shown.remove(); shown = null; b.textContent = "🌐 Traduzir"; return; }
    b.disabled = true; b.textContent = "Traduzindo…";
    try {
      const r = await translate(getText());
      shown = document.createElement("div");
      shown.className = "tr-out";
      shown.textContent = r ? r.text : "Já está em " + langName(langPrefs.target) + ".";
      if (r) { const s = document.createElement("small"); s.textContent = ` · traduzido${r.from ? " do " + langName(r.from) : ""}`; shown.append(s); }
      (typeof mount === "function" ? mount() : mount).append(shown);
      b.textContent = "Ocultar tradução";
    } catch (err) {
      console.warn("Tradução:", err);
      b.textContent = "🌐 Traduzir";
      const { toast } = await import("./utils.js");
      toast("Não foi possível traduzir agora (o serviço gratuito pode ter atingido o limite do dia).");
    } finally { b.disabled = false; }
  };
  return b;
}

// no iPhone o reconhecimento de voz disputa o microfone com a chamada e corta o áudio
export const hasSpeech = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition) && !window.papoDesktop && !isIOS;

export function initLangSettings() {
  const fill = (id, value, set) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    LANGS.forEach(([code, name]) => { const o = document.createElement("option"); o.value = code; o.textContent = name; sel.append(o); });
    sel.value = LANGS.some(l => l[0] === value) ? value : "pt";
    sel.onchange = () => set(sel.value);
  };
  fill("st-lang-target", langPrefs.target, v => { langPrefs.target = v; });
  fill("st-lang-spoken", langPrefs.spoken, v => { langPrefs.spoken = v; });
  const cc = document.getElementById("st-cc-translate");
  if (cc) { cc.checked = langPrefs.autoCaptions; cc.onchange = () => { langPrefs.autoCaptions = cc.checked; }; }
}
