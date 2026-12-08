/* ==========================================================
   Descobrir › Análises
   Dados que normalmente ficam em plataformas pagas, usando só o que
   elas (ou fontes equivalentes) liberam de graça e sem chave:
   - Sentimento: Fear & Greed Index (alternative.me, exige crédito visível)
   - Mercado global: CoinGecko /global
   - On-chain do Bitcoin: mempool.space (taxas, hashrate, ajuste de dificuldade)
   - Derivativos: Binance Futures (funding, open interest, long/short)
   - DeFi: DefiLlama (TVL por rede, stablecoins, protocolos que mais faturam)
   - Calculadora de preço médio e lucro (estilo CryptoTrader.Tax), só no aparelho
   - Vitrine das plataformas pagas com o que elas oferecem de graça (links)
   ========================================================== */
import { toast } from "./utils.js";
import { el, button, store } from "./ui.js";

const PERP = ["BTC", "ETH", "SOL", "XRP", "BNB", "DOGE", "HYPE", "SUI"];

/* plataformas pagas que têm conteúdo gratuito: não copiamos nada pago, só levamos até lá */
const PLATFORMS = [
  { name: "CryptoQuant", ico: "🧪", url: "https://cryptoquant.com/", free: "Gráficos on-chain gratuitos (fluxo das corretoras, reservas, MVRV), insights diários da comunidade e a página de alertas.", tag: "On-chain" },
  { name: "CryptoRank", ico: "🏅", url: "https://cryptorank.io/", free: "Calendário de desbloqueio de tokens, rodadas de investimento (funding rounds), ICO/IDO e airdrops em andamento.", tag: "Unlocks e fundraising" },
  { name: "CoinLedger (ex-CryptoTrader.Tax)", ico: "🧾", url: "https://coinledger.io/", free: "Importa transações e mostra o relatório de lucros de graça (paga só para baixar o relatório final) e tem guias de impostos.", tag: "Impostos" },
  { name: "Tokenomist (ex-Token Unlocks)", ico: "🔓", url: "https://tokenomist.ai/", free: "Próximos desbloqueios de tokens e calendário de emissão dos principais projetos.", tag: "Unlocks" },
  { name: "CoinGlass", ico: "📉", url: "https://www.coinglass.com/", free: "Liquidações, mapa de calor de liquidação, open interest e funding de todas as corretoras.", tag: "Derivativos" },
  { name: "Glassnode Studio", ico: "🔬", url: "https://studio.glassnode.com/", free: "Algumas métricas on-chain básicas no plano gratuito e a newsletter semanal The Week On-chain.", tag: "On-chain" },
  { name: "Messari", ico: "📚", url: "https://messari.io/", free: "Perfis de projetos, notícias e parte dos relatórios de pesquisa liberados sem assinatura.", tag: "Pesquisa" },
  { name: "Dune", ico: "🧮", url: "https://dune.com/browse/dashboards", free: "Milhares de painéis públicos e gratuitos feitos pela comunidade (DEX, NFTs, L2, memecoins).", tag: "Painéis" },
  { name: "Arkham", ico: "🕵️", url: "https://intel.arkm.com/", free: "Rastreia carteiras de fundos, corretoras e baleias, com alertas gratuitos.", tag: "Carteiras" },
  { name: "Token Terminal", ico: "💼", url: "https://tokenterminal.com/", free: "Parte das métricas financeiras dos protocolos (receita, usuários) aberta sem assinatura.", tag: "Fundamentos" },
  { name: "L2BEAT", ico: "🧱", url: "https://l2beat.com/", free: "Comparativo totalmente gratuito de redes de camada 2: valor travado, riscos e atividade.", tag: "Layer 2" },
  { name: "DefiLlama", ico: "🦙", url: "https://defillama.com/", free: "TVL, receitas, desbloqueios, rodadas, hacks e rendimentos (yields). O site é 100% grátis.", tag: "DeFi" }
];

export function renderInsights(body, h) {
  const { section, fill, getJSON, fmtBig, fmtUsd, pct } = h;

  const grid = el("div", "disc-grid");
  body.append(grid);

  // ---------- Sentimento ----------
  const fg = section("😨 Medo e Ganância", "Crypto Fear & Greed Index");
  grid.append(fg.s);
  fill(fg.content, async () => {
    const j = await getJSON("https://api.alternative.me/fng/?limit=31", 30 * 60000);
    const d = j.data || [];
    if (!d.length) return [];
    const v = +d[0].value;
    const LABEL = { "Extreme Fear": "Medo extremo", Fear: "Medo", Neutral: "Neutro", Greed: "Ganância", "Extreme Greed": "Ganância extrema" };
    const gauge = el("div", "fg");
    const dial = el("div", "fg-dial"); dial.style.setProperty("--v", v);
    dial.append(el("b", "", String(v)), el("span", "", LABEL[d[0].value_classification] || d[0].value_classification));
    const hist = el("div", "fg-hist");
    const at = i => d[i] ? `${d[i].value} · ${LABEL[d[i].value_classification] || ""}` : "—";
    [["Ontem", 1], ["Semana passada", 7], ["Mês passado", 30]].forEach(([t, i]) => { const r = el("div"); r.append(el("small", "", t), el("b", "", at(i))); hist.append(r); });
    gauge.append(dial, hist);
    const credit = el("a", "src-credit", "Fonte: Alternative.me Crypto Fear & Greed Index");
    credit.href = "https://alternative.me/crypto/fear-and-greed-index/"; credit.target = "_blank"; credit.rel = "noopener noreferrer";
    return [gauge, credit];
  });

  // ---------- Mercado global ----------
  const gl = section("🌐 Mercado global", "Capitalização total, volume e dominância (CoinGecko)");
  grid.append(gl.s);
  fill(gl.content, async () => {
    const g = (await getJSON("https://api.coingecko.com/api/v3/global", 10 * 60000)).data;
    const stats = el("div", "kpis");
    const kpi = (label, value, extra) => { const k = el("div", "kpi"); k.append(el("small", "", label), el("b", "", value)); if (extra) k.append(extra); stats.append(k); };
    kpi("Capitalização total", fmtBig(g.total_market_cap.usd), pct(g.market_cap_change_percentage_24h_usd));
    kpi("Volume 24h", fmtBig(g.total_volume.usd));
    kpi("Dominância BTC", g.market_cap_percentage.btc.toFixed(1) + "%");
    kpi("Dominância ETH", g.market_cap_percentage.eth.toFixed(1) + "%");
    kpi("Criptomoedas ativas", g.active_cryptocurrencies.toLocaleString("pt-BR"));
    kpi("Mercados", g.markets.toLocaleString("pt-BR"));
    return [stats];
  });

  // ---------- On-chain Bitcoin ----------
  const oc = section("⛓️ Bitcoin on-chain", "Taxas, hashrate e próximo ajuste de dificuldade (mempool.space)");
  grid.append(oc.s);
  fill(oc.content, async () => {
    const [fees, diff, hr, tip] = await Promise.all([
      getJSON("https://mempool.space/api/v1/fees/recommended", 60000),
      getJSON("https://mempool.space/api/v1/difficulty-adjustment", 5 * 60000),
      getJSON("https://mempool.space/api/v1/mining/hashrate/3d", 30 * 60000),
      getJSON("https://mempool.space/api/blocks/tip/height", 60000)
    ]);
    const stats = el("div", "kpis");
    const kpi = (label, value, extra) => { const k = el("div", "kpi"); k.append(el("small", "", label), el("b", "", value)); if (extra) k.append(el("small", "", extra)); stats.append(k); };
    kpi("Taxa rápida", `${fees.fastestFee} sat/vB`, `econômica: ${fees.economyFee} sat/vB`);
    kpi("Taxa em 1 hora", `${fees.hourFee} sat/vB`);
    kpi("Bloco atual", Number(tip).toLocaleString("pt-BR"));
    kpi("Hashrate", (hr.currentHashrate / 1e18).toFixed(0) + " EH/s");
    kpi("Próximo ajuste", (diff.difficultyChange > 0 ? "+" : "") + diff.difficultyChange.toFixed(2) + "%",
      `em ${diff.remainingBlocks} blocos · ${new Date(diff.estimatedRetargetDate).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}`);
    kpi("Progresso da época", diff.progressPercent.toFixed(1) + "%");
    return [stats];
  });

  // ---------- Derivativos ----------
  const dv = section("📉 Derivativos (perpétuos)", "Funding, open interest e long/short na Binance Futures", "wide");
  body.append(dv.s);
  fill(dv.content, async () => {
    const all = await getJSON("https://fapi.binance.com/fapi/v1/premiumIndex", 60000);
    const by = new Map(all.map(x => [x.symbol, x]));
    const rows = await Promise.all(PERP.map(async s => {
      const sym = s + "USDT", p = by.get(sym);
      if (!p) return null;
      const [oi, ls] = await Promise.all([
        getJSON(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${sym}`, 5 * 60000).catch(() => null),
        getJSON(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${sym}&period=1h&limit=1`, 10 * 60000).catch(() => null)
      ]);
      return { s, price: +p.markPrice, funding: +p.lastFundingRate * 100, oi: oi ? +oi.openInterest * +p.markPrice : null, ls: ls?.[0] };
    }));
    const tbl = el("div", "perp");
    const head = el("div", "perp-row head");
    ["Ativo", "Preço", "Funding (8h)", "Open interest", "Contas long × short"].forEach(t => head.append(el("span", "", t)));
    tbl.append(head);
    rows.filter(Boolean).forEach(r => {
      const row = el("div", "perp-row");
      const f = el("span", "pct " + (r.funding > 0 ? "up" : r.funding < 0 ? "down" : ""), r.funding.toFixed(4) + "%");
      const bar = el("span", "ls");
      if (r.ls) {
        const l = +r.ls.longAccount * 100;
        const b = el("i"); b.style.width = l + "%";
        bar.append(b, el("small", "", `${l.toFixed(0)}% × ${(100 - l).toFixed(0)}%`));
      } else bar.append(el("small", "", "—"));
      row.append(el("b", "", r.s), el("span", "", fmtUsd(r.price)), f, el("span", "", r.oi ? fmtBig(r.oi) : "—"), bar);
      tbl.append(row);
    });
    const note = el("p", "src-note", "Funding positivo: quem está comprado paga quem está vendido (mercado otimista). Para liquidações e dados de todas as corretoras, veja o CoinGlass na vitrine abaixo.");
    return [tbl, note];
  });

  // ---------- DeFi ----------
  const grid2 = el("div", "disc-grid");
  body.append(grid2);
  const ch = section("🏦 Redes com mais valor travado (TVL)", "DefiLlama");
  grid2.append(ch.s);
  fill(ch.content, async () => {
    const list = (await getJSON("https://api.llama.fi/v2/chains", 30 * 60000)).sort((a, b) => b.tvl - a.tvl).slice(0, 10);
    const total = list.reduce((s, c) => s + c.tvl, 0);
    return list.map((c, i) => barRow(i + 1, c.name, c.tokenSymbol || "", fmtBig(c.tvl), c.tvl / list[0].tvl, `${(c.tvl / total * 100).toFixed(1)}% do top 10`));
  });
  const st = section("💵 Stablecoins", "Maiores stablecoins em circulação (DefiLlama)");
  grid2.append(st.s);
  fill(st.content, async () => {
    const j = await getJSON("https://stablecoins.llama.fi/stablecoins?includePrices=false", 30 * 60000);
    const list = (j.peggedAssets || []).map(a => ({ ...a, cap: a.circulating?.peggedUSD || 0 })).sort((a, b) => b.cap - a.cap).slice(0, 8);
    return list.map((a, i) => barRow(i + 1, a.symbol, a.name, fmtBig(a.cap), a.cap / list[0].cap));
  });
  const fe = section("💰 Protocolos que mais faturam", "Taxas pagas pelos usuários nas últimas 24h (DefiLlama)");
  grid2.append(fe.s);
  fill(fe.content, async () => {
    const j = await getJSON("https://api.llama.fi/overview/fees?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true", 30 * 60000);
    const list = (j.protocols || []).filter(p => p.total24h).sort((a, b) => b.total24h - a.total24h).slice(0, 10);
    return list.map((p, i) => barRow(i + 1, p.displayName || p.name, (p.category || "") + (p.change_1d != null ? ` · ${p.change_1d > 0 ? "+" : ""}${(+p.change_1d).toFixed(1)}% no dia` : ""), fmtBig(p.total24h), p.total24h / list[0].total24h));
  });

  // ---------- Calculadora ----------
  body.append(calculator(h));

  // ---------- Vitrine ----------
  const vt = section("🧰 Ferramentas pro com recursos grátis", "Plataformas pagas que liberam parte do conteúdo de graça. Abrem no navegador.", "wide");
  body.append(vt.s);
  const cards = el("div", "tools");
  PLATFORMS.forEach(p => {
    const a = el("a", "tool"); a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    const top = el("div", "tool-top"); top.append(el("span", "tool-ico", p.ico), el("b", "", p.name), el("span", "tool-tag", p.tag));
    a.append(top, el("p", "", p.free), el("span", "tool-go", "Abrir ›"));
    cards.append(a);
  });
  vt.content.replaceChildren(cards);
}

function barRow(n, name, sub, value, frac, extra) {
  const r = el("div", "bar-row");
  const nm = el("div", "tok-name"); nm.append(el("b", "", name), el("small", "", extra || sub));
  const v = el("b", "bar-val", value);
  const bar = el("div", "bar"); const i = el("i"); i.style.width = Math.max(2, frac * 100) + "%"; bar.append(i);
  r.append(el("span", "dex-logo", String(n)), nm, v, bar);
  return r;
}

/* ---------- Calculadora de preço médio e lucro (estilo CryptoTrader.Tax) ----------
   As operações ficam só neste aparelho (localStorage). Método: custo médio ponderado. */
function calculator(h) {
  const { section, fmtUsd } = h;
  const KEY = "papo-calc-ops";
  let ops = store.json(KEY, []);
  const sec = section("🧾 Preço médio e lucro", "Registre compras e vendas e veja seu custo médio e o lucro realizado (fica só neste aparelho)", "wide");
  const brl = v => (isFinite(v) ? v : 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const form = el("div", "calc-form");
  const kind = el("select"); [["buy", "Compra"], ["sell", "Venda"]].forEach(([v, t]) => { const o = el("option", "", t); o.value = v; kind.append(o); });
  const asset = el("input"); asset.placeholder = "Ativo (ex.: BTC)"; asset.maxLength = 12;
  const qty = el("input"); qty.type = "number"; qty.step = "any"; qty.min = "0"; qty.placeholder = "Quantidade";
  const price = el("input"); price.type = "number"; price.step = "any"; price.min = "0"; price.placeholder = "Preço unitário (R$)";
  const fee = el("input"); fee.type = "number"; fee.step = "any"; fee.min = "0"; fee.placeholder = "Taxa (R$)";
  const date = el("input"); date.type = "date"; date.value = new Date().toISOString().slice(0, 10);
  const add = button("Adicionar", "primary", () => {
    const a = asset.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""), q = +qty.value, p = +price.value, f = +fee.value || 0;
    if (!a || !(q > 0) || !(p >= 0)) return toast("Preencha ativo, quantidade e preço.");
    if (kind.value === "sell") {
      const held = ops.filter(o => o.asset === a && o.date <= date.value).reduce((s, o) => s + (o.kind === "buy" ? o.qty : -o.qty), 0);
      if (q > held + 1e-12) return toast(held > 0 ? `Até ${date.value.split("-").reverse().join("/")} você tinha só ${+held.toFixed(8)} ${a}.` : `Você não tem ${a} registrado antes dessa data.`);
    }
    ops.push({ id: Date.now(), kind: kind.value, asset: a, qty: q, price: p, fee: f, date: date.value });
    store.setJson(KEY, ops); qty.value = ""; price.value = ""; fee.value = ""; paint();
  });
  form.append(kind, asset, qty, price, fee, date, add);

  const out = el("div", "calc-out");
  const paint = () => {
    out.replaceChildren();
    if (!ops.length) { out.append(el("div", "disc-empty", "Nenhuma operação ainda. Adicione sua primeira compra acima.")); return; }
    // custo médio por ativo, em ordem de data
    const sorted = [...ops].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
    const pos = new Map(); const months = new Map();
    for (const o of sorted) {
      const p = pos.get(o.asset) || { qty: 0, cost: 0, realized: 0 };
      if (o.kind === "buy") { p.qty += o.qty; p.cost += o.qty * o.price + o.fee; }
      else {
        const avg = p.qty ? p.cost / p.qty : 0, q = Math.min(o.qty, p.qty);
        const gain = q * o.price - o.fee - q * avg;
        p.realized += gain; p.qty -= q; p.cost -= q * avg;
        const m = o.date.slice(0, 7), mm = months.get(m) || { sales: 0, gain: 0 };
        mm.sales += o.qty * o.price; mm.gain += gain; months.set(m, mm);
      }
      pos.set(o.asset, p);
    }
    const tbl = el("div", "perp calc");
    const head = el("div", "perp-row head"); ["Ativo", "Quantidade", "Preço médio", "Custo total", "Lucro realizado"].forEach(t => head.append(el("span", "", t)));
    tbl.append(head);
    for (const [a, p] of pos) {
      const r = el("div", "perp-row");
      r.append(el("b", "", a), el("span", "", +p.qty.toFixed(8) + ""), el("span", "", brl(p.qty ? p.cost / p.qty : 0)), el("span", "", brl(p.cost)),
        el("span", "pct " + (p.realized > 0 ? "up" : p.realized < 0 ? "down" : ""), brl(p.realized)));
      tbl.append(r);
    }
    out.append(tbl);
    if (months.size) {
      const mt = el("div", "calc-months");
      mt.append(el("h3", "", "Vendas por mês"));
      [...months].sort().reverse().forEach(([m, v]) => {
        const r = el("div", "calc-month");
        const [y, mo] = m.split("-");
        r.append(el("span", "", new Date(+y, +mo - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })),
          el("span", "", "vendas " + brl(v.sales)), el("b", "pct " + (v.gain >= 0 ? "up" : "down"), "lucro " + brl(v.gain)));
        mt.append(r);
      });
      out.append(mt);
    }
    const list = el("details", "calc-ops");
    list.append(el("summary", "", `Ver operações (${ops.length})`));
    [...sorted].reverse().forEach(o => {
      const r = el("div", "calc-op");
      r.append(el("span", "", `${o.date.split("-").reverse().join("/")} · ${o.kind === "buy" ? "Compra" : "Venda"} ${+o.qty} ${o.asset} a ${brl(o.price)}${o.fee ? ` (taxa ${brl(o.fee)})` : ""}`),
        button("Remover", "link", () => { ops = ops.filter(x => x.id !== o.id); store.setJson(KEY, ops); paint(); }));
      list.append(r);
    });
    const tools = el("div", "calc-tools");
    tools.append(button("Exportar CSV", "", () => {
      const csv = "data;tipo;ativo;quantidade;preco_brl;taxa_brl\n" + sorted.map(o => [o.date, o.kind === "buy" ? "compra" : "venda", o.asset, o.qty, o.price, o.fee].join(";")).join("\n");
      const a = el("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = "papo-operacoes-cripto.csv"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }), button("Apagar tudo", "link danger-link", () => { if (confirm("Apagar todas as operações deste aparelho?")) { ops = []; store.setJson(KEY, ops); paint(); } }));
    out.append(list, tools);
  };
  paint();
  sec.content.replaceChildren(form, out,
    el("p", "src-note", "Cálculo pelo custo médio ponderado, usado na declaração de criptoativos no Brasil. É uma ajuda, não substitui um contador: confira as regras atuais da Receita Federal antes de declarar."));
  return sec.s;
}
