// In-call ringtone: a soft two-note chime on a loop while a call is coming
// in. Shared by the in-chat call UI and the app-wide ring overlay so both
// sound identical (and only one of them ever rings at a time).

export function startRingtone(): () => void {
  if (typeof window === "undefined") return () => {};
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return () => {};
    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    let playing = true;

    const chime = () => {
      if (!playing || ctx.state === "closed") return;
      try {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = "sine";
        osc2.type = "sine";
        osc1.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc2.frequency.setValueAtTime(659.25, ctx.currentTime); // E5

        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.2);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start();
        osc2.start();
        osc1.stop(ctx.currentTime + 1.2);
        osc2.stop(ctx.currentTime + 1.2);
      } catch {
        /* ignore audio error */
      }
    };

    chime();
    const interval = setInterval(chime, 2500);

    return () => {
      playing = false;
      clearInterval(interval);
      void ctx.close().catch(() => {});
    };
  } catch {
    return () => {};
  }
}
