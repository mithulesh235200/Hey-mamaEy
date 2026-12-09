/**
 * Data saver preference: when ON, chat photos wait for a tap instead of
 * loading themselves (videos switch to preload="none" too).
 *
 * The value is a plain localStorage flag broadcast through the shared
 * `heymamaey:preferences-updated` event, so every open view re-reads it.
 */

const KEY = "heymamaey.dataSaver";

export function isDataSaverOn(): boolean {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

export function setDataSaver(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, "true");
    else localStorage.removeItem(KEY);
  } catch {
    /* storage denied — the preference just won't stick */
  }
  window.dispatchEvent(new Event("heymamaey:preferences-updated"));
}
