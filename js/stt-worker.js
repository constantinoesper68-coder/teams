/* ==========================================================
   Reconhecimento de fala automático (Whisper) rodando NO APARELHO.
   - Detecta sozinho o idioma de quem fala (russo, inglês, espanhol…)
   - Transcreve no idioma original; a tradução é feita depois.
   Grátis e sem servidor: o modelo é baixado uma vez (fica no cache do
   navegador) da Hugging Face e roda com WebGPU ou WebAssembly.
   ========================================================== */
import { pipeline, env, Tensor } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";

env.allowLocalModels = false;
env.useBrowserCache = true;

let asr = null, loading = null, device = "wasm";

// frases que o Whisper "inventa" quando só há ruído
const JUNK = /^(\s*[\[(].*[\])]\s*|\.+|obrigad[oa].*|thank(s| you).*|legendas? .*|subt[ií]tulos? .*|продолжение следует.*|редактор субтитров.*|сабтитры.*|ご視聴ありがとうございました.*|you|bye\.?)$/i;

async function load(model) {
  if (asr) return asr;
  if (loading) return loading;
  loading = (async () => {
    let gpu = false;
    try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { gpu = false; }
    device = gpu ? "webgpu" : "wasm";
    const dtype = gpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : { encoder_model: "q8", decoder_model_merged: "q8" };
    const progress = p => { if (p.status === "progress" && p.total) postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total }); };
    try {
      asr = await pipeline("automatic-speech-recognition", model, { device, dtype, progress_callback: progress });
    } catch (e) {
      if (device !== "webgpu") throw e;
      device = "wasm";       // WebGPU falhou: tenta de novo sem placa de vídeo
      asr = await pipeline("automatic-speech-recognition", model, { device, dtype: { encoder_model: "q8", decoder_model_merged: "q8" }, progress_callback: progress });
    }
    return asr;
  })();
  try { return await loading; } finally { loading = null; }
}

/* descobre o idioma: um passo do decodificador e o token de idioma mais provável */
async function detectLanguage(audio) {
  try {
    const cfg = asr.model.generation_config;
    const langs = Object.entries(cfg.lang_to_id || {});
    if (!langs.length) return null;
    const { input_features } = await asr.processor(audio);
    const start = BigInt(cfg.decoder_start_token_id);
    const out = await asr.model({ input_features, decoder_input_ids: new Tensor("int64", [start], [1, 1]) });
    const logits = out.logits.data, vocab = out.logits.dims.at(-1), base = logits.length - vocab;
    let best = null, bestScore = -Infinity;
    for (const [tok, id] of langs) {
      const s = logits[base + id];
      if (s > bestScore) { bestScore = s; best = tok; }
    }
    return best ? best.replace(/[<|>]/g, "") : null;        // "<|ru|>" -> "ru"
  } catch (e) {
    console.warn("Detecção de idioma:", e);
    return null;
  }
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      await load(data.model);
      postMessage({ type: "ready", device });
      return;
    }
    if (data.type === "run") {
      await load(data.model);
      const audio = data.audio;
      const lang = await detectLanguage(audio);
      // sem idioma detectado: traduz direto para o inglês (o Whisper entende qualquer idioma)
      const opts = lang ? { language: lang, task: "transcribe" } : { task: "translate" };
      const out = await asr(audio, opts);
      const text = String(out?.text || "").trim();
      const ok = text && !JUNK.test(text) && text.replace(/[^\p{L}\p{N}]/gu, "").length > 1;
      postMessage({ type: "text", id: data.id, who: data.who, text: ok ? text : "", lang: lang || "en" });
    }
  } catch (e) {
    postMessage({ type: "error", id: data.id, message: String(e?.message || e) });
  }
};
