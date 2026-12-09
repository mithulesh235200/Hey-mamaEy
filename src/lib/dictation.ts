/**
 * Voice typing — speak, and your words land in the message box.
 *
 * Wraps the browser's Web Speech API (Chrome, Edge, Safari ship it; Firefox
 * doesn't). The browser's own speech service does the transcribing — this
 * module only forwards finished phrases and keeps listening through the
 * short pauses Chrome ends on.
 */

export type DictationSession = {
  start: () => void;
  stop: () => void;
};

export type DictationHandlers = {
  /** A finished phrase — append it to the composer. */
  onFinal: (chunk: string) => void;
  /** Recognition is over (stopped, failed, or the component went away). */
  onEnd: () => void;
  /** Human-readable problem; empty string = ignore (aborted / no speech). */
  onError: (message: string) => void;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => SpeechRecognitionLike;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function dictationSupported(): boolean {
  return recognitionCtor() !== null;
}

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed":
    "Microphone access was blocked — allow the microphone for this site, then try again.",
  "service-not-allowed": "The browser blocked its speech service.",
  "audio-capture": "No microphone was found on this device.",
  network: "Voice typing needs an internet connection.",
};

export function createDictation(handlers: DictationHandlers): DictationSession | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  let active = false;
  let finished = false;

  recognition.continuous = true;
  // Final phrases only: interim text would double up when Chrome restarts.
  recognition.interimResults = false;
  recognition.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";

  recognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result || !result.isFinal) continue;
      handlers.onFinal(result[0].transcript);
    }
  };

  recognition.onerror = (event) => {
    const error = event.error ?? "";
    if (error === "aborted" || error === "no-speech") return; // normal course
    handlers.onError(ERROR_MESSAGES[error] ?? "Voice typing stopped.");
    if (error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture") {
      active = false; // permission problems never fix themselves by retrying
    }
  };

  recognition.onend = () => {
    // Chrome ends after a short pause — keep going while the user dictates.
    if (active && !finished) {
      try {
        recognition.start();
      } catch {
        active = false;
        handlers.onEnd();
      }
      return;
    }
    active = false;
    handlers.onEnd();
  };

  return {
    start() {
      if (active) return;
      active = true;
      finished = false;
      try {
        recognition.start();
      } catch {
        active = false;
        handlers.onEnd();
      }
    },
    stop() {
      if (finished) return;
      finished = true;
      active = false;
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
      handlers.onEnd();
    },
  };
}
