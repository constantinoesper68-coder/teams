/* ========= CONFIGURAÇÃO DO SEU PROJETO FIREBASE ========= */
export const firebaseConfig = {
  apiKey: "AIzaSyBsP8I6ak2BgC2Rl8_geoOrak8B-vdGYvw",
  authDomain: "batepapo-98aae.firebaseapp.com",
  projectId: "batepapo-98aae",
  storageBucket: "batepapo-98aae.firebasestorage.app",
  messagingSenderId: "563960147348",
  appId: "1:563960147348:web:91773bd34ab33da3b3f381",
  measurementId: "G-N9G59M2N0C"
};

/* ========= GIFs (KLIPY) =========
   Sem chave, o seletor mostra só os GIFs do próprio Papo (pasta assets/gifs).
   Para buscar milhões de GIFs, crie uma chave grátis em https://partner.klipy.com
   e cole abaixo. A chave de teste tem limite de chamadas; depois peça a de produção
   no mesmo painel. Atenção: o que está neste arquivo é visível para quem usa o site. */
export const KLIPY_KEY = "";

/* ========= WEBRTC =========
   STUN descobre o IP público de cada pessoa, mas NÃO atravessa todo tipo de rede
   (4G/5G de várias operadoras, Wi-Fi de empresa/escola, NAT simétrico). Nesses casos
   a chamada fica em "Conectando…" e cai: é preciso um servidor TURN, que retransmite
   o áudio/vídeo.

   Opção grátis (20 GB/mês): crie uma conta em https://metered.ca/tools/openrelay/ ,
   pegue a API key e o subdomínio do seu app, e preencha abaixo. */
export const TURN = {
  appName: "",   // ex.: "meuapp"  (de https://meuapp.metered.live)
  apiKey: ""     // a API key do painel da Metered
};

const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

/* Se você já tem seu próprio TURN, coloque aqui, por exemplo:
   { urls: "turn:seu-servidor:3478", username: "usuario", credential: "senha" } */
const EXTRA_ICE_SERVERS = [];

let cached = null;
export async function getRtcConfig() {
  if (cached) return cached;
  let iceServers = [...STUN, ...EXTRA_ICE_SERVERS];
  if (TURN.appName && TURN.apiKey) {
    try {
      const r = await fetch(`https://${TURN.appName}.metered.live/api/v1/turn/credentials?apiKey=${TURN.apiKey}`);
      if (!r.ok) throw new Error("HTTP " + r.status);
      iceServers = [...iceServers, ...(await r.json())];
    } catch (e) {
      console.warn("Não foi possível obter credenciais TURN:", e);
    }
  }
  cached = { iceServers, iceCandidatePoolSize: 4 };
  return cached;
}
