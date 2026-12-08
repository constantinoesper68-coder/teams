/* ==========================================================
   Descobrir: portal de notícias e interesses
   - Cripto: cotações, tokens em destaque na Binance e na Bybit, tendências
     da CoinGecko, tokens em alta nas DEX (DexScreener / GeckoTerminal),
     novidades e listagens das corretoras e notícias.
   - Tecnologia e Desenvolvimento: notícias (RSS), Hacker News e dev.to.

   Tudo vem de APIs públicas, sem chave. No navegador algumas fontes
   bloqueiam o acesso (CORS); no app Desktop o pedido sai pelo processo
   principal do Electron e funciona com todas.
   ========================================================== */
import { db } from "./firebase.js";
import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { $, toast } from "./utils.js";
import { state } from "./state.js";
import { showView } from "./nav.js";
import { sfx } from "./sound.js";
import { friendList } from "./friends.js";
import { myServers } from "./servers.js";
import { sendTextTo } from "./chat.js";
import { renderInsights } from "./insights.js";
import { el, svg, button, iconBtn, modal, store, ago, desktop, focusMain } from "./ui.js";

/* ---------- fontes ---------- */
const RSS = {
  crypto: [
    { name: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
    { name: "Cointelegraph", url: "https://cointelegraph.com/rss" },
    { name: "Portal do Bitcoin", url: "https://portaldobitcoin.uol.com.br/feed/" },
    { name: "Livecoins", url: "https://livecoins.com.br/feed/" }
  ],
  tech: [
    { name: "Tecnoblog", url: "https://tecnoblog.net/feed/" },
    { name: "Canaltech", url: "https://canaltech.com.br/rss/" },
    { name: "The Verge", url: "https://www.theverge.com/rss/index.xml" },
    { name: "TechCrunch", url: "https://techcrunch.com/feed/" }
  ],
  dev: [
    { name: "GitHub Blog", url: "https://github.blog/feed/" },
    { name: "Smashing Magazine", url: "https://www.smashingmagazine.com/feed/" }
  ]
};
const TABS = [
  { id: "foryou", label: "Para você", ico: "✨" },
  { id: "crypto", label: "Cripto", ico: "🪙" },
  { id: "dex", label: "DEX", ico: "🦄" },
  { id: "insights", label: "Análises", ico: "📈" },
  { id: "tech", label: "Tecnologia", ico: "💡" },
  { id: "dev", label: "Desenvolvimento", ico: "👩‍💻" }
];
const DEFAULT_WATCH = ["BTC", "ETH", "SOL", "BNB", "XRP"];
const STABLE = /^(USDT|USDC|FDUSD|TUSD|DAI|BUSD|USDE|USDD|PYUSD|EUR|EURI|USD1|BFUSD|XUSD|AEUR)$/;

let tab = store.get("papo-disc-tab") || "foryou";
let interests = store.json("papo-disc-interests", ["crypto", "tech", "dev"]);
let watch = store.json("papo-disc-watch", DEFAULT_WATCH);
let refreshTimer = null;
const cache = new Map();          // url -> { at, data }

/* ---------- busca de dados ---------- */
async function getText(url, ttl = 60000, body = null) {
  const key = body ? url + "|" + body : url;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  // o mesmo endereço pedido por vários cards ao mesmo tempo vira um pedido só
  if (pending.has(key)) return pending.get(key);
  const job = (async () => {
    const d = desktop();
    if (d?.fetchText) return withTimeout(d.fetchText(url, body), TIMEOUT_MS);      // Electron: sem CORS
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const r = await fetch(url, body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal }
        : { signal: ctrl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.text();
    } finally { clearTimeout(t); }
  })();
  pending.set(key, job);
  try {
    const data = await job;
    cache.set(key, { at: Date.now(), data });
    return data;
  } finally { pending.delete(key); }
}
const TIMEOUT_MS = 15000;      // nada fica em "Carregando…" para sempre
const pending = new Map();
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("tempo esgotado")), ms))]);
const getJSON = async (url, ttl) => JSON.parse(await getText(url, ttl));
const postJSON = async (url, obj, ttl) => JSON.parse(await getText(url, ttl, JSON.stringify(obj)));

async function firstOk(urls, ttl) {
  let err;
  for (const u of urls) { try { return await getJSON(u, ttl); } catch (e) { err = e; } }
  throw err;
}

function parseRSS(xml, source) {
  const docx = new DOMParser().parseFromString(xml, "text/xml");
  const nodes = [...docx.querySelectorAll("item, entry")].slice(0, 15);
  return nodes.map(n => {
    const txt = s => n.querySelector(s)?.textContent?.trim() || "";
    let link = txt("link");
    if (!link) link = n.querySelector("link")?.getAttribute("href") || "";
    const date = txt("pubDate") || txt("published") || txt("updated") || txt("dc\\:date");
    const raw = txt("description") || txt("summary") || txt("content");
    const summary = new DOMParser().parseFromString(raw, "text/html").body.textContent.replace(/\s+/g, " ").trim().slice(0, 220);
    let img = n.querySelector("enclosure[type^='image']")?.getAttribute("url")
      || [...n.getElementsByTagName("*")].find(x => /thumbnail|content$/i.test(x.tagName) && /^https:/.test(x.getAttribute("url") || "") && /\.(jpe?g|png|webp)/i.test(x.getAttribute("url")))?.getAttribute("url") || "";
    return { title: txt("title"), url: link, source, at: Date.parse(date) || 0, summary, img };
  }).filter(x => x.title && /^https?:\/\//.test(x.url));
}

async function rss(feed) {
  try { return parseRSS(await getText(feed.url, 10 * 60000), feed.name); }
  catch (e) {
    if (desktop()) throw e;
    // no navegador, os feeds passam por um conversor público que libera o acesso
    const j = await getJSON("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(feed.url), 10 * 60000);
    if (j.status !== "ok") throw new Error(j.message || "rss2json");
    return j.items.slice(0, 15).map(i => ({
      title: i.title, url: i.link, source: feed.name, at: Date.parse(i.pubDate?.replace(" ", "T") + "Z") || 0,
      summary: new DOMParser().parseFromString(i.description || "", "text/html").body.textContent.replace(/\s+/g, " ").trim().slice(0, 220),
      img: /^https:/.test(i.thumbnail || "") ? i.thumbnail : (/^https:/.test(i.enclosure?.link || "") && /image/.test(i.enclosure?.type || "") ? i.enclosure.link : "")
    }));
  }
}

async function news(kind) {
  const feeds = RSS[kind] || [];
  const jobs = feeds.map(f => rss(f).catch(e => { console.warn("Feed", f.name, e); return []; }));
  if (kind === "dev") {
    jobs.push(getJSON("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=20", 5 * 60000)
      .then(j => j.hits.filter(h => h.url).map(h => ({ title: h.title, url: h.url, source: "Hacker News", at: h.created_at_i * 1000, summary: `▲ ${h.points} pontos · ${h.num_comments} comentários`, img: "" })))
      .catch(() => []));
    jobs.push(getJSON("https://dev.to/api/articles?top=2&per_page=15", 10 * 60000)
      .then(a => a.map(x => ({ title: x.title, url: x.url, source: "DEV", at: Date.parse(x.published_at), summary: x.description || "", img: x.cover_image || x.social_image || "" })))
      .catch(() => []));
  }
  const all = (await Promise.all(jobs)).flat();
  const seen = new Set();
  return all.filter(i => !seen.has(i.url) && seen.add(i.url)).sort((a, b) => b.at - a.at);
}

/* ---------- cripto ---------- */
const BINANCE = ["https://api.binance.com", "https://data-api.binance.vision"];
async function binance24h() {
  return firstOk(BINANCE.map(b => b + "/api/v3/ticker/24hr"), 60000);
}
async function bybitSpot() {
  const j = await getJSON("https://api.bybit.com/v5/market/tickers?category=spot", 60000);
  return j.result?.list || [];
}
const coingeckoTrending = () => getJSON("https://api.coingecko.com/api/v3/search/trending", 5 * 60000);
const dexBoosts = () => getJSON("https://api.dexscreener.com/token-boosts/top/v1", 5 * 60000);
const dexPairs = (chain, addrs) => getJSON(`https://api.dexscreener.com/tokens/v1/${chain}/${addrs.join(",")}`, 5 * 60000);
const geckoPools = () => getJSON("https://api.geckoterminal.com/api/v2/networks/trending_pools?include=base_token,network", 5 * 60000);
async function dexScreenerBoosts() {
    const boosts = (await dexBoosts()).slice(0, 10);
    // busca preço e variação dos tokens, agrupando por rede
    const byChain = new Map();
    boosts.forEach(b => byChain.set(b.chainId, [...(byChain.get(b.chainId) || []), b.tokenAddress]));
    const pairs = (await Promise.all([...byChain].map(([c, a]) => dexPairs(c, a.slice(0, 30)).catch(() => [])))).flat();
    const best = new Map();
    for (const p of pairs) {
      const k = p.baseToken?.address?.toLowerCase();
      if (k && (!best.has(k) || (p.liquidity?.usd || 0) > (best.get(k).liquidity?.usd || 0))) best.set(k, p);
    }
    return boosts.map(b => {
      const p = best.get(b.tokenAddress.toLowerCase());
      return tokenRow({ symbol: p?.baseToken?.symbol || b.tokenAddress.slice(0, 6), name: `${p?.baseToken?.name || ""} · ${b.chainId}`,
        price: p?.priceUsd ?? null, change: p?.priceChange?.h24 ?? null, volume: p?.volume?.h24 ?? null, star: false, url: b.url });
    });
  }

async function binanceListings() {
  const j = await getJSON("https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&catalogId=48&pageNo=1&pageSize=10", 10 * 60000);
  const arts = j.data?.catalogs?.[0]?.articles || j.data?.articles || [];
  return arts.map(a => ({ title: a.title, url: `https://www.binance.com/pt-BR/support/announcement/${a.code}`, source: "Binance", at: a.releaseDate || 0, summary: "", img: "" }));
}
async function bybitListings() {
  const j = await getJSON("https://api.bybit.com/v5/announcements/index?locale=en-US&type=new_crypto&limit=10", 10 * 60000);
  return (j.result?.list || []).map(a => ({ title: a.title, url: a.url, source: "Bybit", at: a.dateTimestamp || a.publishTime || 0, summary: a.description || "", img: "" }));
}

const fmtUsd = v => {
  v = +v;
  if (!isFinite(v)) return "—";
  if (v >= 1000) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (v >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v >= 0.01) return "$" + v.toFixed(4);
  return "$" + v.toPrecision(3);
};
const fmtBig = v => {
  v = +v; if (!isFinite(v)) return "—";
  if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + " bi";
  if (v >= 1e6) return "$" + (v / 1e6).toFixed(1) + " mi";
  if (v >= 1e3) return "$" + (v / 1e3).toFixed(0) + " mil";
  return "$" + v.toFixed(0);
};
const pct = v => {
  v = +v;
  const s = el("span", "pct " + (v > 0 ? "up" : v < 0 ? "down" : ""), (v > 0 ? "▲ " : v < 0 ? "▼ " : "") + Math.abs(v).toFixed(2) + "%");
  return s;
};

/* ---------- tela ---------- */
function shell() {
  const v = $("view-discover");
  if (v.dataset.ready) return;
  v.dataset.ready = "1";
  const head = el("header", "head disc-head");
  const back = el("button", "back", "Voltar"); back.type = "button"; back.onclick = () => $("app").classList.remove("chatting");
  const t = el("span", "head-title"); t.innerHTML = svg("compass") + "<b>Descobrir</b>";
  const tabs = el("div", "disc-tabs"); tabs.id = "disc-tabs"; tabs.setAttribute("role", "tablist");
  TABS.forEach(x => {
    const b = el("button", "disc-tab", `${x.ico} ${x.label}`); b.type = "button"; b.dataset.tab = x.id; b.setAttribute("role", "tab");
    b.onclick = () => { tab = x.id; store.set("papo-disc-tab", tab); render(); };
    tabs.append(b);
  });
  head.append(back, t, tabs, el("span", "grow"),
    iconBtn("refresh", "Atualizar", "", () => { cache.clear(); render(); }),
    button("Interesses", "", openInterests));
  const body = el("div", "disc-body"); body.id = "disc-body";
  v.append(head, body);
}

function section(title, sub, cls = "") {
  const s = el("section", "disc-sec " + cls);
  const h = el("header", "disc-sec-head");
  h.append(el("h2", "", title));
  if (sub) h.append(el("small", "", sub));
  const content = el("div", "disc-sec-body");
  content.append(el("div", "disc-loading", "Carregando…"));
  s.append(h, content);
  return { s, content };
}

async function fill(content, job) {
  try {
    const nodes = await job();
    content.replaceChildren(...(nodes.length ? nodes : [el("div", "disc-empty", "Nada por aqui agora.")]));
  } catch (e) {
    console.warn("Descobrir:", e);
    content.replaceChildren(el("div", "disc-empty", desktop()
      ? "Não foi possível carregar esta fonte agora. Tente atualizar."
      : "Esta fonte bloqueia o acesso pelo navegador. Abra no app Desktop do Papo para ver."));
  }
}

function newsCard(n, big = false) {
  const a = el("article", "news" + (big ? " big" : ""));
  if (n.img && /^https:\/\//.test(n.img)) {
    const img = el("img", "news-img"); img.loading = "lazy"; img.alt = ""; img.referrerPolicy = "no-referrer"; img.src = n.img;
    img.onerror = () => img.remove();
    a.append(img);
  }
  const body = el("div", "news-body");
  const meta = el("div", "news-meta"); meta.append(el("b", "", n.source), el("span", "", n.at ? ago(n.at) : ""));
  const link = el("a", "news-title", n.title); link.href = n.url; link.target = "_blank"; link.rel = "noopener noreferrer";
  body.append(meta, link);
  if (n.summary) body.append(el("p", "news-sum", n.summary));
  const acts = el("div", "news-acts");
  acts.append(button("Compartilhar", "link", () => share(`📰 ${n.title}\n${n.url}`)));
  body.append(acts);
  a.append(body);
  return a;
}

function tokenRow({ symbol, name, price, change, volume, extra, url, star = true }) {
  const r = el("div", "tok");
  const sym = symbol.toUpperCase();
  const ico = el("span", "tok-ico", sym.slice(0, 3));
  const nm = el("div", "tok-name"); nm.append(el("b", "", sym), el("small", "", name || extra || ""));
  const pr = el("div", "tok-price"); pr.append(el("b", "", price != null ? fmtUsd(price) : "—"));
  if (change != null) pr.append(pct(change));
  const vol = el("small", "tok-vol", volume != null ? "Vol " + fmtBig(volume) : "");
  r.append(ico, nm, vol, pr);
  if (star) {
    const on = watch.includes(sym);
    const s = el("button", "tok-star" + (on ? " on" : ""), on ? "★" : "☆"); s.type = "button";
    s.title = on ? "Tirar da minha lista" : "Acompanhar"; s.setAttribute("aria-label", s.title);
    s.onclick = e => {
      e.stopPropagation();
      watch = on ? watch.filter(x => x !== sym) : [...watch, sym].slice(-12);
      store.setJson("papo-disc-watch", watch); render();
    };
    r.append(s);
  }
  if (url) { r.classList.add("link"); r.onclick = () => window.open(url, "_blank", "noopener"); }
  return r;
}

async function renderCrypto(body, compact = false) {
  // minha lista (cotações Binance)
  const w = section("⭐ Minha lista", "Cotações em tempo real (Binance, par USDT)");
  body.append(w.s);
  let tickers = null;
  const loadTickers = () => (tickers ||= binance24h().catch(e => { tickers = null; throw e; }));
  fill(w.content, async () => {
    const all = await loadTickers();
    const by = new Map(all.map(t => [t.symbol, t]));
    const strip = el("div", "tok-strip");
    for (const s of watch) {
      const t = by.get(s + "USDT");
      const c = el("div", "tok-chip");
      c.append(el("b", "", s), el("span", "", t ? fmtUsd(t.lastPrice) : "—"));
      if (t) c.append(pct(t.priceChangePercent));
      c.title = "Abrir na Binance"; c.onclick = () => window.open(`https://www.binance.com/pt-BR/trade/${s}_USDT`, "_blank", "noopener");
      strip.append(c);
    }
    return [strip];
  });

  const grid = el("div", "disc-grid");
  body.append(grid);

  const g = section("🚀 Em alta na Binance", "Maiores altas em 24h, pares USDT com volume acima de US$ 5 mi");
  grid.append(g.s);
  fill(g.content, async () => {
    const all = (await loadTickers()).filter(t => t.symbol.endsWith("USDT") && !STABLE.test(t.symbol.slice(0, -4)) && +t.quoteVolume > 5e6);
    return [...all].sort((a, b) => b.priceChangePercent - a.priceChangePercent).slice(0, compact ? 5 : 10)
      .map(t => tokenRow({ symbol: t.symbol.slice(0, -4), price: t.lastPrice, change: t.priceChangePercent, volume: t.quoteVolume,
        url: `https://www.binance.com/pt-BR/trade/${t.symbol.slice(0, -4)}_USDT` }));
  });

  const v = section("📊 Maior volume na Binance", "Os pares mais negociados nas últimas 24h");
  grid.append(v.s);
  fill(v.content, async () => {
    const all = (await loadTickers()).filter(t => t.symbol.endsWith("USDT") && !STABLE.test(t.symbol.slice(0, -4)));
    return [...all].sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, compact ? 5 : 10)
      .map(t => tokenRow({ symbol: t.symbol.slice(0, -4), price: t.lastPrice, change: t.priceChangePercent, volume: t.quoteVolume,
        url: `https://www.binance.com/pt-BR/trade/${t.symbol.slice(0, -4)}_USDT` }));
  });

  const b = section("🔥 Em alta na Bybit", "Maiores altas em 24h no mercado à vista (USDT)");
  grid.append(b.s);
  fill(b.content, async () => {
    const all = (await bybitSpot()).filter(t => t.symbol.endsWith("USDT") && !STABLE.test(t.symbol.slice(0, -4)) && +t.turnover24h > 1e6);
    return all.sort((a, c) => c.price24hPcnt - a.price24hPcnt).slice(0, compact ? 5 : 10)
      .map(t => tokenRow({ symbol: t.symbol.slice(0, -4), price: t.lastPrice, change: t.price24hPcnt * 100, volume: t.turnover24h,
        url: `https://www.bybit.com/pt-BR/trade/spot/${t.symbol.slice(0, -4)}/USDT` }));
  });

  const cg = section("🌟 Tendências na CoinGecko", "Os tokens mais buscados nas últimas 24h");
  grid.append(cg.s);
  fill(cg.content, async () => {
    const j = await coingeckoTrending();
    return (j.coins || []).slice(0, compact ? 5 : 10).map(({ item: c }) => tokenRow({
      symbol: c.symbol, name: c.name + (c.market_cap_rank ? ` · #${c.market_cap_rank}` : ""),
      price: c.data?.price, change: c.data?.price_change_percentage_24h?.usd, volume: null,
      url: `https://www.coingecko.com/pt/moedas/${c.id}`
    }));
  });

  const hl = section("🟢 Hyperliquid agora", "Perpétuos mais negociados e maiores altas em 24h");
  body.append(hl.s);
  hl.s.classList.add("wide");
  fill(hl.content, () => hyperliquid(true));

  if (compact) return;

  const more = el("button", "disc-more", "🦄 Ver ranking das DEX e destaques da Jupiter, Raydium, Uniswap, PancakeSwap… ›");
  more.type = "button"; more.onclick = () => { tab = "dex"; store.set("papo-disc-tab", tab); render(); };
  body.append(more);

  const ann = section("📣 Novas listagens nas corretoras", "Anúncios oficiais da Binance e da Bybit", "wide");
  body.append(ann.s);
  fill(ann.content, async () => {
    const lists = await Promise.allSettled([binanceListings(), bybitListings()]);
    const items = lists.filter(x => x.status === "fulfilled").flatMap(x => x.value).sort((a, b) => b.at - a.at).slice(0, 12);
    if (!items.length && lists.every(x => x.status === "rejected")) throw lists[0].reason;
    const box = el("div", "news-grid");
    box.append(...items.map(n => newsCard(n)));
    return [box];
  });

  const nw = section("🗞️ Notícias de cripto", "CoinDesk, Cointelegraph, Portal do Bitcoin, Livecoins", "wide");
  body.append(nw.s);
  fill(nw.content, async () => {
    const box = el("div", "news-grid");
    box.append(...(await news("crypto")).slice(0, 18).map((n, i) => newsCard(n, i === 0)));
    return [box];
  });
}


/* ---------- DEX: ranking e destaques das principais ---------- */
const DEXES = [
  { id: "hyperliquid", label: "Hyperliquid", sub: "Perpétuos on-chain: maiores volumes e altas em 24h" },
  { id: "jupiter", label: "Jupiter", sub: "Tokens em alta na Solana (agregador Jupiter)" },
  { id: "raydium", label: "Raydium", sub: "Pools com maior volume na Raydium (Solana)" },
  { id: "uniswap", label: "Uniswap", sub: "Pools com maior volume na Uniswap v3 (Ethereum)", gt: ["eth", "uniswap_v3"] },
  { id: "pancake", label: "PancakeSwap", sub: "Pools com maior volume na PancakeSwap v3 (BNB Chain)", gt: ["bsc", "pancakeswap-v3-bsc"] },
  { id: "aerodrome", label: "Aerodrome", sub: "Pools com maior volume na Aerodrome (Base)", gt: ["base", "aerodrome-base"] },
  { id: "orca", label: "Orca", sub: "Pools com maior volume na Orca (Solana)", gt: ["solana", "orca"] }
];
let dexPick = store.get("papo-disc-dex") || "hyperliquid";

async function hyperliquid(compact) {
  const [meta, ctxs] = await postJSON("https://api.hyperliquid.xyz/info", { type: "metaAndAssetCtxs" }, 60000);
  const rows = meta.universe.map((u, i) => ({ u, c: ctxs[i] })).filter(r => r.c && !r.u.isDelisted && +r.c.prevDayPx > 0)
    .map(r => ({ sym: r.u.name, price: +r.c.markPx, change: (r.c.markPx / r.c.prevDayPx - 1) * 100, vol: +r.c.dayNtlVlm,
      oi: +r.c.openInterest * +r.c.markPx, funding: +r.c.funding * 100 }));
  const row = r => tokenRow({ symbol: r.sym, name: `OI ${fmtBig(r.oi)} · funding ${r.funding.toFixed(4)}%`, price: r.price, change: r.change,
    volume: r.vol, url: `https://app.hyperliquid.xyz/trade/${r.sym}` });
  const top = [...rows].sort((a, b) => b.vol - a.vol).slice(0, compact ? 6 : 10);
  const up = [...rows].filter(r => r.vol > 1e6).sort((a, b) => b.change - a.change).slice(0, compact ? 6 : 10);
  const wrap = el("div", "disc-split");
  const col = (t, list) => { const c = el("div"); c.append(el("h3", "", t), ...list.map(row)); return c; };
  wrap.append(col("Maior volume", top), col("Maiores altas (vol. > US$ 1 mi)", up));
  return [wrap];
}

async function jupiter() {
  const list = await getJSON("https://lite-api.jup.ag/tokens/v2/toptrending/24h?limit=15", 5 * 60000);
  return list.map(t => tokenRow({
    symbol: t.symbol, name: `${t.name}${t.mcap ? " · cap " + fmtBig(t.mcap) : ""}`, price: t.usdPrice,
    change: t.stats24h?.priceChange ?? null,
    volume: t.stats24h ? (t.stats24h.buyVolume || 0) + (t.stats24h.sellVolume || 0) : null,
    star: false, url: `https://jup.ag/tokens/${t.id}`
  }));
}

async function raydium() {
  const j = await getJSON("https://api-v3.raydium.io/pools/info/list?poolType=all&poolSortField=volume24h&sortType=desc&pageSize=15&page=1", 5 * 60000);
  return (j.data?.data || []).map(p => tokenRow({
    symbol: `${p.mintA?.symbol || "?"}/${p.mintB?.symbol || "?"}`, name: `TVL ${fmtBig(p.tvl)} · APR ${(+p.day?.apr || 0).toFixed(1)}%`,
    price: null, change: null, volume: p.day?.volume, star: false,
    url: `https://raydium.io/swap/?inputMint=${p.mintA?.address}&outputMint=${p.mintB?.address}`
  }));
}

async function geckoDex([net, dex]) {
  const j = await getJSON(`https://api.geckoterminal.com/api/v2/networks/${net}/dexes/${dex}/pools?sort=h24_volume_usd_desc`, 5 * 60000);
  return (j.data || []).slice(0, 15).map(p => {
    const a = p.attributes;
    return tokenRow({ symbol: a.name.replace(/\s+\d+(\.\d+)?%$/, ""), name: `TVL ${fmtBig(a.reserve_in_usd)}`, price: a.base_token_price_usd,
      change: a.price_change_percentage?.h24, volume: a.volume_usd?.h24, star: false,
      url: `https://www.geckoterminal.com/${net}/pools/${a.address}` });
  });
}

function dexJob(d, compact) {
  if (d.id === "hyperliquid") return () => hyperliquid(compact);
  if (d.id === "jupiter") return jupiter;
  if (d.id === "raydium") return raydium;
  return () => geckoDex(d.gt);
}

function renderDex(body) {
  // ranking geral das DEX por volume (DefiLlama)
  const rk = section("🏆 Ranking das DEX", "Volume negociado em 24h e variação do dia (DefiLlama)", "wide");
  body.append(rk.s);
  fill(rk.content, async () => {
    const j = await getJSON("https://api.llama.fi/overview/dexs?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true", 10 * 60000);
    const list = (j.protocols || []).filter(p => p.total24h).sort((a, b) => b.total24h - a.total24h).slice(0, 15);
    const tbl = el("div", "dex-rank");
    list.forEach((p, i) => {
      const r = el("div", "dex-row");
      const logo = el("span", "dex-logo", String(i + 1));
      const nm = el("div", "tok-name"); nm.append(el("b", "", p.displayName || p.name), el("small", "", (p.chains || []).slice(0, 4).join(", ")));
      const v = el("div", "tok-price"); v.append(el("b", "", fmtBig(p.total24h)));
      if (p.change_1d != null) v.append(pct(p.change_1d));
      r.append(logo, nm, el("small", "tok-vol", p.total7d ? "7d " + fmtBig(p.total7d) : ""), v);
      if (p.slug) { r.classList.add("link"); r.onclick = () => window.open(`https://defillama.com/dexs/${p.slug}`, "_blank", "noopener"); }
      tbl.append(r);
    });
    return [tbl];
  });

  // destaques de cada DEX
  const pick = el("div", "dex-chips"); pick.setAttribute("role", "tablist");
  const box = el("div");
  const paint = () => {
    pick.replaceChildren(...DEXES.map(d => {
      const b = el("button", "dex-chip" + (d.id === dexPick ? " on" : ""), d.label); b.type = "button";
      b.onclick = () => { dexPick = d.id; store.set("papo-disc-dex", d.id); paint(); };
      return b;
    }));
    const d = DEXES.find(x => x.id === dexPick) || DEXES[0];
    const s = section(`🔎 Destaques na ${d.label}`, d.sub, "wide");
    box.replaceChildren(s.s);
    fill(s.content, dexJob(d, false));
  };
  body.append(pick, box);
  paint();

  // tokens em alta em várias DEX ao mesmo tempo
  const grid = el("div", "disc-grid");
  body.append(grid);
  const dx = section("🦄 Pools em alta (todas as redes)", "GeckoTerminal");
  grid.append(dx.s);
  fill(dx.content, async () => {
    const j = await geckoPools();
    const inc = new Map((j.included || []).map(x => [x.type + ":" + x.id, x.attributes]));
    return (j.data || []).slice(0, 10).map(p => {
      const a = p.attributes, base = inc.get("token:" + p.relationships?.base_token?.data?.id) || {};
      const net = inc.get("network:" + p.relationships?.network?.data?.id)?.name || p.relationships?.network?.data?.id || "";
      return tokenRow({ symbol: base.symbol || a.name.split("/")[0].trim(), name: `${a.name} · ${net}`, price: a.base_token_price_usd,
        change: a.price_change_percentage?.h24, volume: a.volume_usd?.h24, star: false,
        url: `https://www.geckoterminal.com/${p.relationships?.network?.data?.id}/pools/${a.address}` });
    });
  });
  const ds = section("⚡ Mais impulsionados na DexScreener", "Tokens com mais boosts ativos");
  grid.append(ds.s);
  fill(ds.content, dexScreenerBoosts);
}

async function renderNews(body, kind, title, sub, n = 24) {
  const s = section(title, sub, "wide");
  body.append(s.s);
  fill(s.content, async () => {
    const box = el("div", "news-grid");
    box.append(...(await news(kind)).slice(0, n).map((x, i) => newsCard(x, i === 0)));
    return [box];
  });
}

function render() {
  shell();
  document.querySelectorAll(".disc-tab").forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on));
  });
  const body = $("disc-body");
  body.replaceChildren();
  if (tab === "crypto") renderCrypto(body);
  else if (tab === "dex") renderDex(body);
  else if (tab === "insights") renderInsights(body, { section, fill, getJSON, fmtBig, fmtUsd, pct });
  else if (tab === "tech") renderNews(body, "tech", "💡 Tecnologia", "Tecnoblog, Canaltech, The Verge, TechCrunch");
  else if (tab === "dev") renderNews(body, "dev", "👩‍💻 Desenvolvimento", "Hacker News, DEV, GitHub Blog, Smashing Magazine");
  else {
    const hi = el("div", "disc-hello");
    const h = new Date().getHours();
    hi.append(el("h1", "", `${h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"}, ${state.me?.username || ""}!`),
      el("p", "", "Um resumo do que está acontecendo nos assuntos que você segue."));
    body.append(hi);
    if (!interests.length) body.append(el("div", "disc-empty", "Escolha seus interesses no botão “Interesses” lá em cima."));
    if (interests.includes("crypto")) renderCrypto(body, true);
    if (interests.includes("tech")) renderNews(body, "tech", "💡 Tecnologia", "Últimas notícias", 6);
    if (interests.includes("dev")) renderNews(body, "dev", "👩‍💻 Desenvolvimento", "Últimas notícias", 6);
  }
}

function openInterests() {
  modal((card, close) => {
    card.append(el("h2", "srv-h", "Seus interesses"), el("p", "srv-sub", "Escolha o que aparece em “Para você”."));
    const opts = [["crypto", "🪙 Cripto e mercado"], ["tech", "💡 Tecnologia e atualidades"], ["dev", "👩‍💻 Desenvolvimento de software"]];
    const boxes = opts.map(([id, label]) => {
      const l = el("label", "check disc-int"); const c = el("input"); c.type = "checkbox"; c.checked = interests.includes(id); c.value = id;
      l.append(c, " " + label); card.append(l); return c;
    });
    const wl = el("input"); wl.value = watch.join(", "); wl.placeholder = "BTC, ETH, SOL";
    const f = el("label", "srv-field", "Tokens da minha lista (separe por vírgula)"); f.append(wl); card.append(f);
    const a = el("div", "srv-actions");
    a.append(button("Cancelar", "link", close), button("Salvar", "primary", () => {
      interests = boxes.filter(b => b.checked).map(b => b.value);
      watch = wl.value.toUpperCase().split(/[\s,;]+/).map(s => s.replace(/[^A-Z0-9]/g, "")).filter(Boolean).slice(0, 12);
      if (!watch.length) watch = DEFAULT_WATCH;
      store.setJson("papo-disc-interests", interests); store.setJson("papo-disc-watch", watch);
      close(); render();
    }));
    card.append(a);
  });
}

/* ---------- compartilhar em uma conversa ou canal ---------- */
export function share(text) {
  modal((card, close) => {
    card.append(el("h2", "srv-h", "Compartilhar"), el("p", "srv-sub", text.split("\n")[0]));
    const list = el("div", "share-list");
    const row = (ico, label, fn) => {
      const b = el("button", "share-row"); b.type = "button";
      b.append(el("span", "share-ico", ico), el("span", "", label));
      b.onclick = async () => { b.disabled = true; if (await fn()) { toast("Compartilhado!"); sfx("send"); close(); } else b.disabled = false; };
      list.append(b);
    };
    const friends = friendList().sort((a, b) => a.username.localeCompare(b.username, "pt-BR"));
    if (friends.length) list.append(el("h4", "", "Amigos"));
    friends.forEach(f => row("👤", f.username, () => sendTextTo(f.uid, text)));
    const srvs = myServers();
    if (srvs.length) list.append(el("h4", "", "Canais"));
    for (const s of srvs) for (const c of (s.channels || []).filter(c => c.type === "text")) {
      row("#", `${c.name} · ${s.name}`, async () => {
        try {
          await addDoc(collection(db, "servers", s.id, "channels", c.id, "messages"),
            { uid: state.me.uid, name: state.me.username, text: text.slice(0, 2000), createdAt: serverTimestamp() });
          return true;
        } catch (e) { console.warn(e); toast("Não foi possível compartilhar."); return false; }
      });
    }
    if (!friends.length && !srvs.length) list.append(el("div", "disc-empty", "Adicione amigos ou entre em um servidor para compartilhar."));
    const copy = button("Copiar link", "", async () => {
      try { await navigator.clipboard.writeText(text.split("\n").pop()); toast("Link copiado."); close(); } catch (e) { toast("Não foi possível copiar."); }
    });
    const acts = el("div", "srv-actions"); acts.append(copy);
    card.append(list, acts);
  });
}

/* ---------- navegação ---------- */
export function openDiscover(t) {
  if (t) { tab = t; store.set("papo-disc-tab", t); }
  showView("discover");
  focusMain();
  render();
  clearInterval(refreshTimer);
  // cotações se atualizam sozinhas enquanto a tela está aberta
  refreshTimer = setInterval(() => {
    if ($("view-discover").classList.contains("hidden")) return clearInterval(refreshTimer);
    if (document.hidden || (tab !== "crypto" && tab !== "foryou")) return;
    if (document.activeElement && $("view-discover").contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    const y = $("disc-body").scrollTop;
    render();
    requestAnimationFrame(() => { $("disc-body").scrollTop = y; });
  }, 90000);
}

export function initDiscover() {
  $("rail-discover").onclick = () => openDiscover();
  document.addEventListener("viewchange", () => {
    $("rail-discover").classList.toggle("on", !$("view-discover").classList.contains("hidden"));
  });
}
