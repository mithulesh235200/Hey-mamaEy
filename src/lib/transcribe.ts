/**
 * On-device voice-note transcription ("Show text" under a voice note) —
 * free, private, and offline after the first model download.
 *
 * The audio never leaves the device (the app is privacy-first): no API
 * key, no server call. The cost is one ~40 MB speech-model download the
 * first time (the browser caches it), then a few seconds per note.
 *
 * Pipeline: fetch the note (Storage URL or inline data: URL), decode it
 * with the Web Audio API (the browser already plays these formats), then
 * downmix + resample to whisper's 16 kHz mono and run whisper-tiny —
 * multilingual, so English / हिन्दी / தமிழ் all work; the model picks the
 * language itself.
 *
 * Transcripts are cached per message in localStorage (device-local, like
 * every other preference here) so a note is never transcribed twice.
 */

const MODEL_ID = "Xenova/whisper-tiny";
const SAMPLE_RATE = 16_000;
/** Long notes are trimmed to this, not rejected — bounds time + memory. */
const MAX_SECONDS = 300;
const CACHE_KEY = "heymamaey.transcripts";
const CACHE_LIMIT = 100;

type AsrResult = { text?: string };
type AsrFn = (audio: Float32Array, options?: Record<string, unknown>) => Promise<AsrResult>;

/** The model load is expensive — share one promise across all notes. */
let asrPromise: Promise<AsrFn> | null = null;

function loadAsr(): Promise<AsrFn> {
  if (!asrPromise) {
    asrPromise = (async () => {
      // Dynamic import: the ~1 MB speech runtime stays out of the main
      // bundle and only loads when someone actually taps "Show text".
      const { env, pipeline } = await import("@huggingface/transformers");
      // No model files ship with the app — always fetch from the Hugging
      // Face hub (the browser caches the download after the first use).
      env.allowLocalModels = false;
      const asr = await pipeline("automatic-speech-recognition", MODEL_ID, {
        dtype: "q8",
      });
      return asr as unknown as AsrFn;
    })();
    // A failed load (offline, CDN down) must not poison every later tap.
    asrPromise.catch(() => {
      asrPromise = null;
    });
  }
  return asrPromise;
}

type TranscriptEntry = { t: string; at: number };

function readCache(): Record<string, TranscriptEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, TranscriptEntry>) : {};
  } catch {
    return {};
  }
}

/** Cached transcript for a message, or null (never transcribed / expired). */
export function getCachedTranscript(messageId: string): string | null {
  try {
    return readCache()[messageId]?.t ?? null;
  } catch {
    return null;
  }
}

function saveTranscript(messageId: string, text: string): void {
  try {
    const all = readCache();
    all[messageId] = { t: text, at: Date.now() };
    // Cap the cache: drop the oldest entries first (never quota-fail the app).
    const ids = Object.keys(all);
    if (ids.length > CACHE_LIMIT) {
      ids
        .sort((a, b) => (all[a]?.at ?? 0) - (all[b]?.at ?? 0))
        .slice(0, ids.length - CACHE_LIMIT)
        .forEach((id) => delete all[id]);
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    /* private mode / quota — the transcript still shows, just not cached */
  }
}

async function fetchAudioBuffer(dataUrl: string): Promise<ArrayBuffer> {
  const res = await fetch(dataUrl);
  if (!res.ok) throw new Error(`audio fetch failed (${res.status})`);
  return res.arrayBuffer();
}

/** Decode with the browser (webm/opus, m4a, ogg — whatever it can play). */
async function decodeAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const Ctor: typeof AudioContext =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
    AudioContext;
  const ctx = new Ctor();
  try {
    return await ctx.decodeAudioData(bytes);
  } finally {
    void ctx.close().catch(() => {});
  }
}

/** Downmix to mono and linear-resample to whisper's 16 kHz, trimmed. */
function toMono16k(buf: AudioBuffer): Float32Array {
  const rate = buf.sampleRate;
  const channels = buf.numberOfChannels;
  const frames = Math.min(buf.length, MAX_SECONDS * rate);

  const mono = new Float32Array(frames);
  for (let c = 0; c < channels; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < frames; i++) mono[i] = (mono[i] ?? 0) + (data[i] ?? 0);
  }
  if (channels > 1) for (let i = 0; i < frames; i++) mono[i] = (mono[i] ?? 0) / channels;

  const outFrames = Math.max(1, Math.round((frames / rate) * SAMPLE_RATE));
  if (rate === SAMPLE_RATE) return mono.subarray(0, outFrames);

  const out = new Float32Array(outFrames);
  const step = rate / SAMPLE_RATE;
  for (let i = 0; i < outFrames; i++) {
    const pos = i * step;
    const i0 = Math.floor(pos);
    const a = mono[Math.min(i0, frames - 1)] ?? 0;
    const b = mono[Math.min(i0 + 1, frames - 1)] ?? 0;
    out[i] = a + (b - a) * (pos - i0);
  }
  return out;
}

/**
 * Transcribe a voice note. Returns the text ("" = no speech found).
 * Cached results come back instantly; otherwise the model loads (first
 * time only) and the audio runs through whisper.
 */
export async function transcribeVoiceNote(messageId: string, dataUrl: string): Promise<string> {
  const cached = getCachedTranscript(messageId);
  if (cached) return cached;

  const bytes = await fetchAudioBuffer(dataUrl);
  const audio = toMono16k(await decodeAudio(bytes));
  const asr = await loadAsr();
  const out = await asr(audio, { chunk_length_s: 30, stride_length_s: 5 });
  const text = (out?.text ?? "").trim();
  if (text) saveTranscript(messageId, text);
  return text;
}
