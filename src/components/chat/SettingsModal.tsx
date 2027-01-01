import { useState, useEffect, useRef } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { buildDiagnostics, getErrorEntries, hasErrorEntries } from "@/lib/errorReport";
import {
  ArrowLeft,
  X,
  Palette,
  Volume2,
  Sliders,
  Shield,
  Smartphone,
  ALargeSmall,
  Check,
  Radio,
  Sparkles,
  Copy,
  RefreshCw,
  Bell,
  Moon,
  Sun,
  SunMoon,
  Zap,
  Flame,
  Waves,
  Key,
  Link2,
  QrCode,
  Eye,
  EyeOff,
  Download,
  Trash2,
  Lightbulb,
  Keyboard,
  MousePointerClick,
  BookOpen,
  Camera,
  HardDrive,
  Languages,
} from "lucide-react";
import { toast } from "sonner";
import { Capacitor } from "@capacitor/core";
import {
  regenerateId,
  setDisplayName,
  getPermanentKey,
  getBackupPayload,
  restoreFromPermanentKey,
  forgetIdentity,
  deleteAccount,
  hydrate,
  isEphemeralDevice,
  setEphemeralDevice,
  unblockUser,
  useChatState,
} from "@/lib/heymama";
import { markKeyBackupDone } from "@/lib/keyBackupNudge";
import {
  changeLockPasscode,
  needsAppLock,
  removeAppLock,
  setupAppLock,
  validateLockPasscode,
} from "@/lib/appLock";
import { t, setAppLang, APP_LANGUAGES, getAppLang } from "@/lib/i18n";
import {
  ACCENTS,
  THEMES,
  applyAccent,
  applyTheme,
  loadAccent,
  loadTheme,
  type Accent,
  type Theme,
} from "@/lib/theme";
import { enablePushForUser, disableWebPush, flushPushToken } from "@/lib/push";
import { setLinkPreviewPref } from "@/lib/linkPreview";
import { getAutoDownloadMode, type AutoDownloadMode } from "@/lib/dataSaver";
import { confirmAction } from "@/lib/confirm";
import { getQuietHours, isQuietNow, setQuietHours, type QuietHours } from "@/lib/quietHours";
import {
  awayStatus,
  awayUntilLabel,
  next6pm,
  rescheduleAway,
  turnAwayOff,
  turnAwayOn,
  updateAwayText,
  useAwayMessage,
} from "@/lib/awayMessage";
import { fileToContactPhoto } from "@/lib/contactPhotos";
import { removeProfilePhoto, saveProfilePhoto, useProfilePhoto } from "@/lib/profilePhotos";
import {
  ABOUT_MAX,
  fetchProfileAbouts,
  removeProfileAbout,
  saveProfileAbout,
  useProfileAbout,
} from "@/lib/profileAbout";
import {
  clearRevealPasscode,
  hasRevealPasscode,
  setRevealPasscode,
  validateRevealPasscode,
  verifyRevealPasscode,
} from "@/lib/revealPasscode";
import { ScanLinkModal } from "./ScanLinkModal";
import { DeviceLinkModal } from "./DeviceLinkModal";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  listLinkedDevices,
  logoutThisLinkedDevice,
  readLinkedDeviceFlag,
  revokeLinkedDevice,
  type LinkedDeviceFlag,
  type LinkedDeviceRow,
} from "@/lib/linkedDevices";

export type { Accent, Theme };
export type Density = "comfortable" | "compact";

/** Root font-size step: sm 14px · md 16px · lg 18px · xl 20px. */
export type TextSize = "sm" | "md" | "lg" | "xl";

/** Text-size picker: the "Aa" sample is rem-based so it scales like the UI.
 *  Labels resolve at CALL time (see textSizeLabel) rather than module scope:
 *  this chunk can evaluate before the lazily-loaded Hindi/Tamil dictionary
 *  lands, and module-scope t() would freeze these four labels in English. */
const TEXT_SIZE_OPTIONS: { value: TextSize; sample: string }[] = [
  { value: "sm", sample: "0.75rem" },
  { value: "md", sample: "0.875rem" },
  { value: "lg", sample: "1rem" },
  { value: "xl", sample: "1.125rem" },
];

function textSizeLabel(value: TextSize): string {
  return t(`set.ts.${value}`);
}

/** "just now" / "5m ago" / "2h ago" / "3d ago" for the linked-devices list. */
function lastActiveLabel(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return t("set.justNow");
  const m = Math.floor(ms / 60_000);
  if (m < 60) return t("set.mAgo").replace("{n}", String(m));
  const h = Math.floor(m / 60);
  if (h < 24) return t("set.hAgo").replace("{n}", String(h));
  return t("set.dAgo").replace("{n}", String(Math.floor(h / 24)));
}

/** English "until …" tail from awayUntilLabel(), mapped to a translated
 *  sentence. Kept at module scope — t() re-reads on the language reload. */
function awayStatusLabel(): string {
  const until = awayUntilLabel();
  if (!until.startsWith("until ")) return t("set.awayOnOff");
  const time = until.slice("until ".length);
  if (time === "you turn it off") return t("set.awayOnOff");
  return t("set.awayOnAt").replace("{time}", time);
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  displayName: string;
}

// Theme ids/labels/previews live in @/lib/theme (shared with Sidebar); only
// the card icons are presentation and stay here.
const THEME_ICONS: Record<Theme, React.ReactNode> = {
  auto: <SunMoon className="size-4 text-indigo-400" />,
  dark: <Moon className="size-4 text-cyan-400" />,
  light: <Sun className="size-4 text-amber-500" />,
  cyberpunk: <Zap className="size-4 text-pink-400" />,
  sunset: <Flame className="size-4 text-amber-400" />,
  ocean: <Waves className="size-4 text-sky-400" />,
};

function savePreference(key: string, value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event("heymamaey:preferences-updated"));
}

/** 1536 → "1.5 KB", 5368709120 → "5.0 GB" — human-readable storage sizes. */
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = n / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[i] ?? "KB"}`;
}

export function SettingsModal({ open, onClose, userId, displayName }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<
    "appearance" | "audio" | "density" | "account" | "storage" | "language" | "help"
  >("appearance");
  // Storage tab: live origin usage (stays hidden when the browser can't
  // measure) and a one-shot "cache cleared" confirmation.
  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number } | null>(null);
  const [cacheCleared, setCacheCleared] = useState(false);
  useEffect(() => {
    if (activeTab !== "storage") return;
    let cancelled = false;
    const read = async () => {
      try {
        const est = await navigator.storage?.estimate?.();
        if (!cancelled && est && typeof est.usage === "number" && typeof est.quota === "number") {
          setStorageInfo({ usage: est.usage, quota: est.quota });
        }
      } catch {
        /* measurement denied — the bar simply stays hidden */
      }
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [activeTab]);
  const storageRatio =
    storageInfo && storageInfo.quota > 0 ? Math.min(1, storageInfo.usage / storageInfo.quota) : 0;
  // Drop every cache we own. Messages, sent photos, drafts and settings are
  // never touched — the offline snapshot and profile photos are data, not
  // cache. Everything cleared here re-builds itself on demand.
  const clearAppCache = async (): Promise<void> => {
    let hadCache = false;
    try {
      if (typeof caches !== "undefined") {
        const names = await caches.keys();
        await Promise.all(names.map((name) => caches.delete(name)));
        hadCache = names.length > 0;
      }
    } catch {
      /* cache API blocked — keep going with localStorage */
    }
    try {
      // Link previews re-fetch the next time a link is sent — pure cache.
      if (localStorage.getItem("heymamaey.linkPreviews.v1") !== null) {
        localStorage.removeItem("heymamaey.linkPreviews.v1");
        hadCache = true;
      }
    } catch {
      /* storage blocked */
    }
    // Re-measure so the bar shows what actually freed up.
    try {
      const est = await navigator.storage?.estimate?.();
      if (est && typeof est.usage === "number" && typeof est.quota === "number") {
        setStorageInfo({ usage: est.usage, quota: est.quota });
      }
    } catch {
      /* ignore */
    }
    setCacheCleared(true);
    toast.success(
      hadCache ? "Cache cleared — media re-downloads when opened" : "Nothing cached to clear",
    );
  };
  const [editingName, setEditingName] = useState(displayName);
  // OUR About line: edited in place, saved to the server on demand. The
  // dirty flag keeps a fresh fetch from clobbering text being typed.
  const [editingAbout, setEditingAbout] = useState("");
  const [aboutDirty, setAboutDirty] = useState(false);
  const [aboutBusy, setAboutBusy] = useState(false);

  // Permanent Secret Access Key State
  const [showPermanentKey, setShowPermanentKey] = useState(false);
  // Reveal gate: null = idle (key hidden), "set" = choose a passcode the
  // first time, "verify" = enter the existing passcode before every reveal.
  const [passcodePrompt, setPasscodePrompt] = useState<null | "set" | "verify">(null);
  const [passInput, setPassInput] = useState("");
  const [passConfirm, setPassConfirm] = useState("");
  const [passError, setPassError] = useState("");
  const [passBusy, setPassBusy] = useState(false);
  const [restoreInput, setRestoreInput] = useState("");
  const [restoreToken, setRestoreToken] = useState("");
  const [showRestoreForm, setShowRestoreForm] = useState(false);
  const [ephemeral, setEphemeral] = useState<boolean>(() => isEphemeralDevice());

  // OUR profile photo — saved on the server so every friend sees it;
  // reactive, so the circle updates the moment the save lands.
  const myPhoto = useProfilePhoto(userId);
  // OUR About line — same deal: reactive, so the field shows the saved text.
  const myAbout = useProfileAbout(userId);
  // Reactive blocklist backing the "Blocked people" card (Identity & Code).
  const { blockedUsers } = useChatState();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // AWAY MESSAGE — the app answers for you while you're busy. Device-local
  // (see lib/awayMessage); the preset only decides the auto-stop time at
  // the moment the session is switched on.
  const away = useAwayMessage();
  const [awayPreset, setAwayPreset] = useState<"1h" | "6pm" | "manual">("1h");
  const awayOn = awayStatus() === "on";
  const toggleAway = () => {
    if (awayOn) {
      turnAwayOff();
      toast.success("Away message off");
      return;
    }
    const until =
      awayPreset === "1h" ? Date.now() + 3_600_000 : awayPreset === "6pm" ? next6pm() : null;
    turnAwayOn(away.text, until);
    toast.success("Away message on", { description: "The app will answer for you." });
  };

  const permanentKey = getPermanentKey();

  const handleCopyPermanentKey = async () => {
    // Belt and braces: the blur overlay already blocks these buttons, but the
    // handler itself must refuse to copy a key the passcode hasn't revealed.
    if (!showPermanentKey) return;
    try {
      await navigator.clipboard.writeText(permanentKey);
      markKeyBackupDone();
      toast.success("Permanent Access Key Copied!", {
        description: "Keep this key safe to access your account anywhere.",
      });
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleCopyBackup = async () => {
    if (!showPermanentKey) return;
    try {
      const payload = await getBackupPayload();
      await navigator.clipboard.writeText(payload);
      markKeyBackupDone();
      toast.success("Encrypted Backup Copied!", {
        description: "Keep it with your access key — the backup only unlocks with your key.",
      });
    } catch (err) {
      toast.error("Backup failed", {
        description: err instanceof Error ? err.message : "Copy failed",
      });
    }
  };

  const [isRestoring, setIsRestoring] = useState(false);
  const [showScanQr, setShowScanQr] = useState(false);
  const [showLinkQr, setShowLinkQr] = useState(false);
  // WhatsApp's split: the PHONE scans, the COMPUTER only displays a code —
  // desktop never gets a camera scanner. Native builds are always phones.
  const isMobile = useIsMobile();
  const canScan = Capacitor.isNativePlatform() || isMobile;

  const [linkedDevices, setLinkedDevices] = useState<LinkedDeviceRow[]>([]);
  const [linkedLoading, setLinkedLoading] = useState(false);
  const [linkedFlag, setLinkedFlag] = useState<LinkedDeviceFlag | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmSelfLogout, setConfirmSelfLogout] = useState(false);
  const [confirmDeleteAcct, setConfirmDeleteAcct] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // Gap C: App Lock — setup / change / remove. `lockOn` mirrors the stored
  // config so the section flips without reopening Settings.
  const [lockOn, setLockOn] = useState(() => needsAppLock());
  const [lockPrimary, setLockPrimary] = useState("");
  const [lockDuress, setLockDuress] = useState("");
  const [lockCurrent, setLockCurrent] = useState("");
  const [lockNext, setLockNext] = useState("");
  const [lockBusy, setLockBusy] = useState(false);
  const [confirmRemoveLock, setConfirmRemoveLock] = useState(false);

  // Linked-devices list (the phone's view): refresh whenever settings opens.
  useEffect(() => {
    if (!open) return;
    setLinkedFlag(readLinkedDeviceFlag());
    let alive = true;
    setLinkedLoading(true);
    listLinkedDevices()
      .then((rows) => {
        if (alive) setLinkedDevices(rows);
      })
      .catch(() => {
        if (alive) setLinkedDevices([]);
      })
      .finally(() => {
        if (alive) setLinkedLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const handleRevokeLinked = async (device: LinkedDeviceRow) => {
    // Two-step confirm — a stray tap must not sign out your computer.
    if (confirmRevokeId !== device.device_id) {
      setConfirmRevokeId(device.device_id);
      return;
    }
    setConfirmRevokeId(null);
    const ok = await revokeLinkedDevice(device.device_id);
    if (ok) {
      setLinkedDevices((rows) => rows.filter((r) => r.device_id !== device.device_id));
      toast.success("Device logged out", {
        description: `${device.device_name} no longer has access.`,
      });
    } else {
      toast.error("Couldn't log out that device", {
        description: "Check your connection and try again.",
      });
    }
  };

  const handleSelfLogout = async () => {
    if (!confirmSelfLogout) {
      setConfirmSelfLogout(true);
      return;
    }
    await logoutThisLinkedDevice();
    toast.success("Signed out", {
      description: "This device no longer has access to your chats.",
    });
    onClose();
  };

  /**
   * Gap #12 — two-step confirm like Log out: one tap arms it, the second
   * tap destroys the account on the server AND on this device.
   */
  const handleDeleteAccount = async () => {
    if (deleteBusy) return;
    if (!confirmDeleteAcct) {
      setConfirmDeleteAcct(true);
      return;
    }
    setConfirmDeleteAcct(false);
    setDeleteBusy(true);
    try {
      const res = await deleteAccount();
      if (res.ok) {
        toast.success("Account deleted", {
          description:
            "This identity is gone from the device and the server. A fresh one was created.",
        });
        onClose();
      } else {
        toast.error("Couldn't delete the account", { description: res.error });
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  /**
   * Entry point for BOTH reveal buttons. The key never enters the DOM until
   * the passcode for this device is satisfied: first time → choose one,
   * every time after → verify the stored hash.
   */
  const requestReveal = () => {
    setPassInput("");
    setPassConfirm("");
    setPassError("");
    setPasscodePrompt(hasRevealPasscode() ? "verify" : "set");
  };

  const hideKey = () => {
    setShowPermanentKey(false);
    setPasscodePrompt(null);
    setPassInput("");
    setPassConfirm("");
    setPassError("");
  };

  const handleSetPasscode = async () => {
    const problem = validateRevealPasscode(passInput);
    if (problem) {
      setPassError(problem);
      return;
    }
    if (passInput !== passConfirm) {
      setPassError(t("set.pwNoMatch"));
      return;
    }
    setPassBusy(true);
    try {
      await setRevealPasscode(passInput);
      setPasscodePrompt(null);
      setShowPermanentKey(true);
      toast.success("Passcode set", {
        description: "Your permanent key now requires it to reveal.",
      });
    } finally {
      setPassBusy(false);
    }
  };

  const handleVerifyPasscode = async () => {
    if (!passInput) {
      setPassError(t("set.pwEnter"));
      return;
    }
    setPassBusy(true);
    try {
      const ok = await verifyRevealPasscode(passInput);
      if (ok) {
        setPasscodePrompt(null);
        setShowPermanentKey(true);
      } else {
        setPassError(t("set.pwWrong"));
      }
    } finally {
      setPassBusy(false);
    }
  };

  const handleForgotPasscode = async () => {
    const ok = await confirmAction({
      title: "Remove the reveal passcode?",
      message:
        "Anyone who can open this device's settings will then be able to reveal your permanent key without it.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) {
      return;
    }
    clearRevealPasscode();
    setPasscodePrompt("set");
    setPassInput("");
    setPassConfirm("");
    setPassError("");
    toast.info("Passcode removed — set a new one to protect your key.");
  };

  const handleRestoreAccount = async () => {
    const key = restoreInput.trim();
    const token = restoreToken.trim();
    if (!key && !token) {
      toast.error("Please enter your permanent access key and/or backup token");
      return;
    }
    setIsRestoring(true);
    const toastId = toast.loading("Syncing identity, spaces & chat history...");
    try {
      const result = await restoreFromPermanentKey(key, token);
      toast.dismiss(toastId);
      if (result.success) {
        toast.success("Access Granted & Data Synced!", {
          description: result.message,
        });
        setRestoreInput("");
        setRestoreToken("");
        setShowRestoreForm(false);
        onClose();
      } else {
        toast.error("Access Failed", {
          description: result.message,
        });
      }
    } catch {
      toast.dismiss(toastId);
      toast.error("Restoration failed");
    } finally {
      setIsRestoring(false);
    }
  };

  // Theme & Accent State
  const [theme, setTheme] = useState<Theme>(() => loadTheme());

  const [accent, setAccent] = useState<Accent>(() => loadAccent());

  // Interactive Preference Toggles
  const [density, setDensity] = useState<Density>(() => {
    if (typeof window === "undefined") return "comfortable";
    return (localStorage.getItem("heymamaey.density") as Density) || "comfortable";
  });

  // Text size: one step the whole app scales by (see styles.css). Anything
  // unknown in storage — or nothing at all — is Medium.
  const [textSize, setTextSize] = useState<TextSize>(() => {
    if (typeof window === "undefined") return "md";
    const raw = localStorage.getItem("heymamaey.textSize");
    return raw === "sm" || raw === "lg" || raw === "xl" ? raw : "md";
  });

  const [soundEffects, setSoundEffects] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("heymamaey.sounds") !== "false";
  });

  const [typingIndicators, setTypingIndicators] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("heymamaey.typing") !== "false";
  });

  // Read-receipt privacy: when OFF this device never stamps read_by, so
  // other people's Message Info shows only "Sent" for you.
  const [readReceipts, setReadReceipts] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("heymamaey.readReceipts") !== "false";
  });

  const [messageNotifications, setMessageNotifications] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("heymamaey.notifications") === "true";
  });

  // Quiet hours: one daily window (device-local) where every notification
  // is silenced. Saved to storage and shipped to the push server, so it
  // holds even while the app is closed.
  const [quiet, setQuiet] = useState<QuietHours>(() => getQuietHours());

  const saveQuiet = (next: QuietHours) => {
    setQuiet(next);
    setQuietHours(next);
    // Push the window to the server immediately — senders filter on it.
    if (userId) void flushPushToken(userId);
  };

  const [mobileBottomBar, setMobileBottomBar] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("heymamaey.mobileBar") !== "false";
  });

  // Media auto-download: when do photos/videos load themselves?
  // "always" | "wifi" (hold on mobile data) | "never" (always hold).
  const [autoDl, setAutoDl] = useState<AutoDownloadMode>(() => {
    if (typeof window === "undefined") return "always";
    return getAutoDownloadMode();
  });

  // Gap I: link previews off = plain links, nothing fetched (privacy +
  // data). Default ON, matching the long-standing behaviour.
  const [linkPreviews, setLinkPreviews] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("heymamaey.linkPreview") !== "false";
  });

  // Escape unwinds one layer at a time: prompt first, then the modal.
  // Layered: a modal opened ON TOP of Settings (device link, QR scan)
  // closes before Settings itself, and the dispatcher swallows the key so
  // nothing underneath reacts either.
  useEscapeClose(() => {
    if (passcodePrompt !== null) {
      setPasscodePrompt(null);
      setPassError("");
      return;
    }
    onClose();
  }, open);

  useEffect(() => {
    applyTheme(theme); // applies, persists, and dispatches the update event
  }, [theme]);

  useEffect(() => {
    applyAccent(accent); // applies, persists, and dispatches the update event
  }, [accent]);

  useEffect(() => {
    localStorage.setItem("heymamaey.density", density);
    document.documentElement.setAttribute("data-density", density);
    window.dispatchEvent(new Event("heymamaey:preferences-updated"));
  }, [density]);

  useEffect(() => {
    try {
      localStorage.setItem("heymamaey.textSize", textSize);
    } catch {
      /* storage blocked — this session still scales */
    }
    document.documentElement.setAttribute("data-text-size", textSize);
    window.dispatchEvent(new Event("heymamaey:preferences-updated"));
  }, [textSize]);

  useEffect(() => {
    savePreference("heymamaey.sounds", String(soundEffects));
  }, [soundEffects]);

  useEffect(() => {
    savePreference("heymamaey.typing", String(typingIndicators));
  }, [typingIndicators]);

  useEffect(() => {
    savePreference("heymamaey.readReceipts", String(readReceipts));
  }, [readReceipts]);

  useEffect(() => {
    savePreference("heymamaey.notifications", String(messageNotifications));
  }, [messageNotifications]);

  useEffect(() => {
    savePreference("heymamaey.mobileBar", String(mobileBottomBar));
  }, [mobileBottomBar]);

  useEffect(() => {
    savePreference("heymamaey.autoDownload", autoDl);
  }, [autoDl]);

  useEffect(() => {
    // Single writer: persists AND pings mounted preview cards.
    setLinkPreviewPref(linkPreviews);
  }, [linkPreviews]);

  useEffect(() => {
    if (!open || !userId) return;
    // Re-ask for OUR line each time settings opens — the newest text, even
    // if it was changed on another linked device.
    void fetchProfileAbouts([userId], { fresh: true });
  }, [open, userId]);

  useEffect(() => {
    // Seed the field from the saved line until the user starts typing.
    if (!aboutDirty) setEditingAbout(myAbout ?? "");
  }, [myAbout, aboutDirty]);

  if (!open) return null;

  const handleSaveName = () => {
    if (!editingName.trim()) {
      toast.error("Name cannot be empty");
      return;
    }
    setDisplayName(editingName.trim());
    toast.success("Display name updated!");
  };

  const handleSaveAbout = async () => {
    setAboutBusy(true);
    try {
      const ok = await saveProfileAbout(userId, editingAbout);
      if (ok) {
        setAboutDirty(false);
        toast.success("About updated", {
          description: "Friends see it the next time they open the app.",
        });
      } else {
        toast.error("Couldn't save your About", {
          description: "Check your connection and try again.",
        });
      }
    } finally {
      setAboutBusy(false);
    }
  };

  const handleRemoveAbout = async () => {
    setAboutBusy(true);
    try {
      const ok = await removeProfileAbout(userId);
      if (ok) {
        setEditingAbout("");
        setAboutDirty(false);
        toast.success("About cleared");
      } else {
        toast.error("Couldn't clear your About", {
          description: "Check your connection and try again.",
        });
      }
    } finally {
      setAboutBusy(false);
    }
  };

  // Pick → resize to the standard 256px circle → store server-side.
  const handlePickPhoto = async (file: File) => {
    setPhotoBusy(true);
    try {
      const dataUrl = await fileToContactPhoto(file);
      const ok = await saveProfilePhoto(userId, dataUrl);
      if (ok) {
        toast.success("Profile photo updated", {
          description: "Friends see it the next time they open the app.",
        });
      } else {
        toast.error("Couldn't save your photo", {
          description: "Check your connection and try again.",
        });
      }
    } catch {
      toast.error("That file isn't a usable image", {
        description: "Pick a JPG, PNG or another picture file.",
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoBusy(true);
    try {
      const ok = await removeProfilePhoto(userId);
      if (ok) toast.success("Profile photo removed");
      else
        toast.error("Couldn't remove your photo", {
          description: "Check your connection and try again.",
        });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      toast.success("Identity Code Copied!", { description: userId });
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleRegenerateId = async () => {
    const ok = await confirmAction({
      title: "Generate a new identity?",
      message: "Your current identity code and backup key will no longer match this account.",
      confirmLabel: "Regenerate",
      destructive: true,
    });
    if (ok) {
      regenerateId();
      toast.success("Identity Regenerated");
    }
  };

  // Gap C: App Lock — three busy-guarded actions (the crypto is slow on
  // purpose: 150k PBKDF2 iterations per passcode check).
  const handleSetupLock = async () => {
    const problem = validateLockPasscode(lockPrimary) ?? validateLockPasscode(lockDuress);
    if (problem) {
      toast.error(problem);
      return;
    }
    if (lockPrimary === lockDuress) {
      toast.error("The two passcodes must be different.");
      return;
    }
    setLockBusy(true);
    try {
      await setupAppLock({ primary: lockPrimary, duress: lockDuress, accessKey: permanentKey });
      setLockOn(true);
      setLockPrimary("");
      setLockDuress("");
      toast.success("App lock is on", {
        description:
          "Next time the app opens it asks for a passcode. The duress code shows a decoy.",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't turn on app lock");
    } finally {
      setLockBusy(false);
    }
  };

  const handleChangeLock = async () => {
    setLockBusy(true);
    try {
      const result = await changeLockPasscode(lockCurrent, lockNext);
      if (result.ok) {
        setLockCurrent("");
        setLockNext("");
        toast.success("Passcode changed");
      } else {
        toast.error(result.error);
      }
    } finally {
      setLockBusy(false);
    }
  };

  const handleRemoveLock = () => {
    if (removeAppLock()) {
      setLockOn(false);
      setConfirmRemoveLock(false);
      toast.success("App lock removed");
    } else {
      toast.error("Unlock with your primary passcode first.");
    }
  };

  const toggleMessageNotifications = async () => {
    if (messageNotifications) {
      setMessageNotifications(false);
      // Stop background delivery too (web: unsubscribe; native keeps its own
      // permission and re-registers on next launch).
      void disableWebPush();
      return;
    }
    if (!("Notification" in window)) {
      toast.error("This device does not support web notifications");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      toast.error("Notification permission was not granted");
      return;
    }
    setMessageNotifications(true);
    // Web: subscribe to Web Push and upload the subscription now (this click
    // is the user gesture browsers require). Native: registration already
    // happens on launch, so this only flips the preference.
    const ok = await enablePushForUser(userId);
    if (Capacitor.isNativePlatform() || ok) {
      toast.success("Message notifications enabled");
    } else {
      toast.error("Notifications enabled, but background push couldn't start");
    }
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl transition-all glow-ring animate-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Sliders className="size-5" />
            </div>
            <div>
              <h2
                id="settings-dialog-title"
                className="text-lg font-bold tracking-tight text-foreground"
              >
                {t("set.header")}
              </h2>
              <p className="text-xs text-muted-foreground">{t("set.headerSub")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Back from settings"
            title={t("set.back")}
            className="flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
          >
            <ArrowLeft className="size-5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="hidden size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:flex"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Modal Layout */}
        <div className="flex min-h-0 flex-col md:flex-row h-[min(480px,calc(90dvh-150px))]">
          {/* Navigation Sidebar Tabs */}
          <div
            role="tablist"
            aria-label="Settings categories"
            className="grid w-full shrink-0 grid-cols-2 gap-1 border-b border-border bg-muted/10 p-2 md:flex md:w-48 md:flex-col md:border-b-0 md:border-r"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "appearance"}
              tabIndex={activeTab === "appearance" ? 0 : -1}
              onClick={() => setActiveTab("appearance")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "appearance"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <Palette className="size-4" /> {t("set.theme")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "density"}
              tabIndex={activeTab === "density" ? 0 : -1}
              onClick={() => setActiveTab("density")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "density"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <Radio className="size-4" /> {t("set.density")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "audio"}
              tabIndex={activeTab === "audio" ? 0 : -1}
              onClick={() => setActiveTab("audio")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "audio"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <Volume2 className="size-4" /> {t("set.audio")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "account"}
              tabIndex={activeTab === "account" ? 0 : -1}
              onClick={() => setActiveTab("account")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "account"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <Shield className="size-4" /> {t("set.identity")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "storage"}
              tabIndex={activeTab === "storage" ? 0 : -1}
              onClick={() => setActiveTab("storage")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "storage"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <HardDrive className="size-4" /> {t("set.storage")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "help"}
              tabIndex={activeTab === "help" ? 0 : -1}
              onClick={() => setActiveTab("help")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "help"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <Lightbulb className="size-4" /> {t("set.tips")}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "language"}
              tabIndex={activeTab === "language" ? 0 : -1}
              onClick={() => setActiveTab("language")}
              className={`flex min-w-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all w-full text-left ${
                activeTab === "language"
                  ? "bg-primary text-primary-foreground shadow-md"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <Languages className="size-4" /> {t("set.language")}
            </button>
          </div>

          {/* Tab Content Area */}
          <div className="flex-1 overflow-y-auto p-6 thin-scroll">
            {/* TAB 1: APPEARANCE & THEMES */}
            {activeTab === "appearance" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1 flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" /> {t("set.themeVibe")}
                  </h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.themeVibeSub")}</p>

                  <div
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    role="radiogroup"
                    aria-label="Color theme"
                  >
                    {THEMES.map((themeDef) => {
                      const isSelected = theme === themeDef.id;
                      return (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          tabIndex={isSelected ? 0 : -1}
                          key={themeDef.id}
                          onClick={() => setTheme(themeDef.id)}
                          className={`radio-card w-full text-left ${isSelected ? "radio-card-selected" : ""}`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex size-9 items-center justify-center rounded-lg border ${themeDef.previewBg}`}
                            >
                              {THEME_ICONS[themeDef.id]}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-foreground">
                                {t(`theme.${themeDef.id}.label`)}
                              </p>
                              <p className="text-[0.625rem] text-muted-foreground">
                                {t(`theme.${themeDef.id}.desc`)}
                              </p>
                            </div>
                          </div>
                          <div
                            className={`size-4 rounded-full border flex items-center justify-center transition-colors ${
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-muted-foreground/40"
                            }`}
                          >
                            {isSelected && <Check className="size-2.5 stroke-[3]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-border pt-5">
                  <h3 className="text-sm font-bold text-foreground mb-1">{t("set.accentTitle")}</h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.accentSub")}</p>

                  <div className="grid grid-cols-5 gap-3">
                    {ACCENTS.map((a) => {
                      const isSelected = accent === a.id;
                      return (
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`Accent color ${a.label}`}
                          key={a.id}
                          onClick={() => setAccent(a.id)}
                          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-all ${
                            isSelected
                              ? "border-primary bg-primary/10 shadow-sm ring-2 ring-primary/40"
                              : "border-border hover:bg-muted/30"
                          }`}
                        >
                          <div
                            className="size-7 rounded-full shadow-inner border border-white/20 flex items-center justify-center transition-transform hover:scale-110"
                            style={{ backgroundColor: a.color }}
                          >
                            {isSelected && <Check className="size-4" style={{ color: a.fg }} />}
                          </div>
                          <span className="text-[0.625rem] font-semibold text-muted-foreground">
                            {t(`accent.${a.id}`)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: RADIO LAYOUT & DENSITY */}
            {activeTab === "density" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1 flex items-center gap-2">
                    <Radio className="size-4 text-primary" /> {t("set.densityTitle")}
                  </h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.densitySub")}</p>

                  <div className="space-y-3" role="radiogroup" aria-label="Message density">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={density === "comfortable"}
                      tabIndex={density === "comfortable" ? 0 : -1}
                      onClick={() => setDensity("comfortable")}
                      className={`radio-card w-full text-left ${density === "comfortable" ? "radio-card-selected" : ""}`}
                    >
                      <div>
                        <p className="text-xs font-bold text-foreground">{t("set.comfortable")}</p>
                        <p className="text-[0.6875rem] text-muted-foreground">
                          {t("set.comfortableSub")}
                        </p>
                      </div>
                      <div
                        className={`size-4 rounded-full border flex items-center justify-center ${
                          density === "comfortable"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/40"
                        }`}
                      >
                        {density === "comfortable" && <Check className="size-2.5 stroke-[3]" />}
                      </div>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={density === "compact"}
                      tabIndex={density === "compact" ? 0 : -1}
                      onClick={() => setDensity("compact")}
                      className={`radio-card w-full text-left ${density === "compact" ? "radio-card-selected" : ""}`}
                    >
                      <div>
                        <p className="text-xs font-bold text-foreground">{t("set.compact")}</p>
                        <p className="text-[0.6875rem] text-muted-foreground">
                          {t("set.compactSub")}
                        </p>
                      </div>
                      <div
                        className={`size-4 rounded-full border flex items-center justify-center ${
                          density === "compact"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/40"
                        }`}
                      >
                        {density === "compact" && <Check className="size-2.5 stroke-[3]" />}
                      </div>
                    </button>
                  </div>
                </div>

                <div className="border-t border-border pt-5">
                  <h3 className="text-sm font-bold text-foreground mb-1 flex items-center gap-2">
                    <ALargeSmall className="size-4 text-primary" /> {t("set.textSize")}
                  </h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.textSizeSub")}</p>

                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Text size">
                    {TEXT_SIZE_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={textSize === option.value}
                        onClick={() => setTextSize(option.value)}
                        className={`rounded-xl border px-1.5 py-2.5 text-center transition-colors ${
                          textSize === option.value
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                        }`}
                      >
                        <span
                          className="block font-bold leading-none"
                          style={{ fontSize: option.sample }}
                          aria-hidden="true"
                        >
                          Aa
                        </span>
                        <span className="mt-1.5 block text-[0.6875rem] font-semibold">
                          {textSizeLabel(option.value)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-border pt-5">
                  <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-2">
                    <Smartphone className="size-4 text-primary" /> {t("set.mobileExp")}
                  </h3>

                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div>
                      <p className="text-xs font-semibold text-foreground">{t("set.mobileBar")}</p>
                      <p className="text-[0.625rem] text-muted-foreground">
                        {t("set.mobileBarSub")}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={mobileBottomBar}
                      aria-label="Show mobile quick navigation bar"
                      onClick={() => setMobileBottomBar(!mobileBottomBar)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        mobileBottomBar ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          mobileBottomBar ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: AUDIO & EFFECTS */}
            {activeTab === "audio" && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-foreground mb-1 flex items-center gap-2">
                  <Volume2 className="size-4 text-primary" /> {t("set.audioTitle")}
                </h3>
                <p className="text-xs text-muted-foreground mb-3">{t("set.audioSub")}</p>

                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div>
                      <p className="text-xs font-semibold text-foreground">{t("set.sfx")}</p>
                      <p className="text-[0.625rem] text-muted-foreground">{t("set.sfxSub")}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={soundEffects}
                      aria-label="Enable sound effects"
                      onClick={() => setSoundEffects(!soundEffects)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        soundEffects ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          soundEffects ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div>
                      <p className="text-xs font-semibold text-foreground">{t("set.typingInd")}</p>
                      <p className="text-[0.625rem] text-muted-foreground">
                        {t("set.typingIndSub")}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={typingIndicators}
                      aria-label="Enable typing indicators"
                      onClick={() => setTypingIndicators(!typingIndicators)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        typingIndicators ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          typingIndicators ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div className="pr-3">
                      <p className="text-xs font-semibold text-foreground">{t("set.msgNotif")}</p>
                      <p className="text-[0.625rem] text-muted-foreground">
                        {t("set.msgNotifSub")}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={messageNotifications}
                      aria-label="Enable message notifications"
                      onClick={() => void toggleMessageNotifications()}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${messageNotifications ? "bg-primary" : "bg-muted"}`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${messageNotifications ? "translate-x-5" : "translate-x-0"}`}
                      />
                    </button>
                  </div>

                  {/* QUIET HOURS — one daily window where every notification
                      is silenced, push included (the schedule rides the
                      token row to the server, so it holds while closed). */}
                  <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="pr-3">
                        <p className="text-xs font-semibold text-foreground">
                          {t("set.quietHours")}
                        </p>
                        <p className="text-[0.625rem] text-muted-foreground">{t("set.quietSub")}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={quiet.enabled}
                        aria-label="Enable quiet hours"
                        onClick={() => saveQuiet({ ...quiet, enabled: !quiet.enabled })}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${quiet.enabled ? "bg-primary" : "bg-muted"}`}
                      >
                        <span
                          className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${quiet.enabled ? "translate-x-5" : "translate-x-0"}`}
                        />
                      </button>
                    </div>
                    {quiet.enabled && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 text-[0.625rem] font-medium text-muted-foreground">
                          {t("set.from")}
                          <input
                            type="time"
                            value={quiet.start}
                            onChange={(e) => saveQuiet({ ...quiet, start: e.target.value })}
                            aria-label="Quiet hours start"
                            className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-[0.625rem] font-medium text-muted-foreground">
                          {t("set.to")}
                          <input
                            type="time"
                            value={quiet.end}
                            onChange={(e) => saveQuiet({ ...quiet, end: e.target.value })}
                            aria-label="Quiet hours end"
                            className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          />
                        </label>
                        {isQuietNow(quiet) && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[0.625rem] font-semibold">
                            {t("set.quietNow")}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* AWAY MESSAGE — one message, written once; while it's
                      on, each person's first new message gets one normal
                      reply from you. Device-local, at most one per person. */}
                  <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="pr-3">
                        <p className="text-xs font-semibold text-foreground">{t("set.away")}</p>
                        <p className="text-[0.625rem] text-muted-foreground">{t("set.awaySub")}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={awayOn}
                        aria-label="Enable away message"
                        onClick={toggleAway}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${awayOn ? "bg-primary" : "bg-muted"}`}
                      >
                        <span
                          className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${awayOn ? "translate-x-5" : "translate-x-0"}`}
                        />
                      </button>
                    </div>
                    <textarea
                      value={away.text}
                      onChange={(e) => updateAwayText(e.target.value)}
                      placeholder={t("set.awayPh")}
                      aria-label="Away message text"
                      rows={2}
                      maxLength={300}
                      className="mt-3 w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "1h", label: t("set.away1h") },
                          { id: "6pm", label: t("set.away6pm") },
                          { id: "manual", label: t("set.awayManual") },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setAwayPreset(preset.id);
                            // Retiming a live session changes only the stop
                            // time — people who already heard keep quiet.
                            if (awayOn) {
                              rescheduleAway(
                                preset.id === "1h"
                                  ? Date.now() + 3_600_000
                                  : preset.id === "6pm"
                                    ? next6pm()
                                    : null,
                              );
                            }
                          }}
                          aria-pressed={awayPreset === preset.id}
                          className={`rounded-full px-2.5 py-1 text-[0.625rem] font-semibold transition-colors ${
                            awayPreset === preset.id
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-foreground hover:bg-secondary/70"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-[0.625rem] text-muted-foreground">
                      {awayOn
                        ? awayStatusLabel()
                        : awayStatus() === "expired"
                          ? t("set.awayExpired")
                          : t("set.awayOff")}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: IDENTITY & ACCOUNT */}
            {activeTab === "account" && (
              <div className="space-y-6">
                {/* PROFILE PHOTO — our own picture, stored on the server so
                    every friend sees it (a device-local photo never leaves
                    the device it was made on). */}
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1">{t("set.photoTitle")}</h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.photoSub")}</p>
                  <div className="flex items-center gap-3">
                    <span className="size-16 shrink-0 overflow-hidden rounded-full border border-border bg-secondary">
                      {myPhoto ? (
                        <img src={myPhoto} alt="" className="size-full object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-xl font-bold text-primary">
                          {(displayName === "You" ? "Y" : displayName)
                            .trim()
                            .charAt(0)
                            .toUpperCase() || "?"}
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={photoBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                      >
                        <Camera className="size-3.5" />
                        {photoBusy
                          ? t("set.photoSaving")
                          : myPhoto
                            ? t("set.photoChange")
                            : t("set.photoChoose")}
                      </button>
                      {myPhoto && (
                        <button
                          type="button"
                          onClick={() => void handleRemovePhoto()}
                          disabled={photoBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-xs font-bold text-destructive transition-colors hover:bg-secondary disabled:opacity-50"
                        >
                          <Trash2 className="size-3.5" />
                          {t("set.removeBtn")}
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(event) => {
                      const input = event.target;
                      const file = input.files?.[0];
                      if (file) void handlePickPhoto(file);
                      input.value = "";
                    }}
                  />
                </div>

                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1">{t("set.nameTitle")}</h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.nameSub")}</p>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      placeholder={t("set.namePh")}
                      className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button
                      onClick={handleSaveName}
                      className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
                    >
                      {t("set.save")}
                    </button>
                  </div>
                </div>

                {/* ABOUT — a short line friends see on this chat's info
                    screen (WhatsApp-style), synced server-side like the
                    photo above. */}
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1">{t("set.aboutTitle")}</h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.aboutSub")}</p>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editingAbout}
                      maxLength={ABOUT_MAX}
                      onChange={(e) => {
                        setEditingAbout(e.target.value);
                        setAboutDirty(true);
                      }}
                      placeholder={t("set.aboutPh")}
                      className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button
                      onClick={() => void handleSaveAbout()}
                      disabled={aboutBusy}
                      className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {t("set.save")}
                    </button>
                    {myAbout && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveAbout()}
                        disabled={aboutBusy}
                        aria-label="Clear About"
                        className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-destructive transition-colors hover:bg-secondary disabled:opacity-50"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-[0.625rem] text-muted-foreground">
                    {editingAbout.trim().length}/{ABOUT_MAX}
                  </p>
                </div>

                {/* PRIVACY — read receipts */}
                <div className="border-t border-border pt-4">
                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div className="pr-3">
                      <p className="text-xs font-semibold text-foreground">
                        {t("set.readReceipts")}
                      </p>
                      <p className="text-[0.625rem] text-muted-foreground">
                        {t("set.readReceiptsSub")}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={readReceipts}
                      aria-label="Send read receipts"
                      onClick={() => setReadReceipts(!readReceipts)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        readReceipts ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          readReceipts ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* MEDIA AUTO-DOWNLOAD — always / Wi-Fi only / never */}
                <div className="border-t border-border pt-4">
                  <div className="rounded-xl border border-border p-3.5 bg-muted/20">
                    <div className="pr-3">
                      <p className="text-xs font-semibold text-foreground">{t("set.dataSaver")}</p>
                      <p className="text-[0.625rem] text-muted-foreground">
                        {t("set.dataSaverSub")}
                      </p>
                    </div>
                    <div
                      className="mt-3 grid grid-cols-3 gap-2"
                      role="radiogroup"
                      aria-label={t("set.dataSaver")}
                    >
                      {(["always", "wifi", "never"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          role="radio"
                          aria-checked={autoDl === mode}
                          onClick={() => setAutoDl(mode)}
                          className={`rounded-lg border px-2 py-2 text-[0.6875rem] font-semibold transition-colors ${
                            autoDl === mode
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {t(
                            mode === "always"
                              ? "set.autoDlAlways"
                              : mode === "wifi"
                                ? "set.autoDlWifi"
                                : "set.autoDlNever",
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* LINK PREVIEWS — gap I: off = plain links, no fetch */}
                <div className="border-t border-border pt-4">
                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div className="pr-3">
                      <p className="text-xs font-semibold text-foreground">{t("set.linkPrev")}</p>
                      <p className="text-[0.625rem] text-muted-foreground">
                        {t("set.linkPrevSub")}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={linkPreviews}
                      aria-label="Link previews"
                      onClick={() => setLinkPreviews(!linkPreviews)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        linkPreviews ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          linkPreviews ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <h3 className="text-sm font-bold text-foreground mb-1">{t("set.idCode")}</h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.idCodeSub")}</p>

                  <div className="flex items-center justify-between rounded-xl border border-border p-3 bg-muted/30">
                    <span className="font-mono text-xs text-foreground font-semibold truncate max-w-[280px]">
                      {userId}
                    </span>
                    <button
                      onClick={handleCopyId}
                      className="flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground hover:bg-muted transition-colors"
                    >
                      <Copy className="size-3.5" /> {t("set.copyCode")}
                    </button>
                  </div>
                </div>

                {/* PERMANENT SECRET ACCESS KEY SECTION */}
                <div className="border-t border-border pt-5">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                        <Key className="size-4 text-primary" /> {t("set.keyTitle")}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{t("set.keySub")}</p>
                    </div>
                    <button
                      onClick={() => (showPermanentKey ? hideKey() : requestReveal())}
                      className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors shrink-0"
                    >
                      {showPermanentKey ? (
                        <>
                          <EyeOff className="size-3.5" /> {t("set.hideKey")}
                        </>
                      ) : (
                        <>
                          <Eye className="size-3.5" /> {t("set.revealKey")}
                        </>
                      )}
                    </button>
                  </div>

                  {/* Permanent Key Display Card */}
                  <div className="relative rounded-2xl border border-primary/30 bg-primary/5 p-4 mt-3">
                    {!showPermanentKey && (
                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-background/85 backdrop-blur-md p-4 text-center">
                        <Key className="size-6 text-primary mb-1 opacity-80" />
                        <span className="text-xs font-semibold text-foreground">
                          {passcodePrompt === "set"
                            ? t("set.setRevealPw")
                            : passcodePrompt === "verify"
                              ? t("set.enterPw")
                              : t("set.keyHidden")}
                        </span>
                        <p className="text-[0.6875rem] text-muted-foreground mt-0.5 mb-2 max-w-[260px]">
                          {passcodePrompt ? t("set.pwProtects") : t("set.keyNeverShare")}
                        </p>

                        {passcodePrompt === null && (
                          <button
                            onClick={requestReveal}
                            className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
                          >
                            {t("set.revealPermanent")}
                          </button>
                        )}

                        {passcodePrompt === "set" && (
                          <div className="w-full max-w-[260px] space-y-2">
                            <input
                              type="password"
                              value={passInput}
                              onChange={(e) => {
                                setPassInput(e.target.value);
                                setPassError("");
                              }}
                              placeholder={t("set.newPwPh")}
                              aria-label="New reveal passcode"
                              autoComplete="new-password"
                              maxLength={64}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            <input
                              type="password"
                              value={passConfirm}
                              onChange={(e) => {
                                setPassConfirm(e.target.value);
                                setPassError("");
                              }}
                              onKeyDown={(e) => e.key === "Enter" && void handleSetPasscode()}
                              placeholder={t("set.repeatPwPh")}
                              aria-label="Confirm reveal passcode"
                              autoComplete="new-password"
                              maxLength={64}
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            {passError && (
                              <p
                                role="alert"
                                className="text-[0.6875rem] font-semibold text-destructive"
                              >
                                {passError}
                              </p>
                            )}
                            <div className="flex gap-2">
                              <button
                                onClick={() => void handleSetPasscode()}
                                disabled={passBusy}
                                className="flex-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                              >
                                {passBusy ? t("set.setting") : t("set.setPw")}
                              </button>
                              <button
                                onClick={() => setPasscodePrompt(null)}
                                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                              >
                                {t("set.cancel")}
                              </button>
                            </div>
                          </div>
                        )}

                        {passcodePrompt === "verify" && (
                          <div className="w-full max-w-[260px] space-y-2">
                            <input
                              type="password"
                              value={passInput}
                              onChange={(e) => {
                                setPassInput(e.target.value);
                                setPassError("");
                              }}
                              onKeyDown={(e) => e.key === "Enter" && void handleVerifyPasscode()}
                              placeholder={t("set.pwPh")}
                              aria-label="Reveal passcode"
                              autoComplete="current-password"
                              maxLength={64}
                              autoFocus
                              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                            {passError && (
                              <p
                                role="alert"
                                className="text-[0.6875rem] font-semibold text-destructive"
                              >
                                {passError}
                              </p>
                            )}
                            <div className="flex gap-2">
                              <button
                                onClick={() => void handleVerifyPasscode()}
                                disabled={passBusy}
                                className="flex-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                              >
                                {passBusy ? t("set.checking") : t("set.unlockKey")}
                              </button>
                              <button
                                onClick={() => setPasscodePrompt(null)}
                                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                              >
                                {t("set.cancel")}
                              </button>
                            </div>
                            <button
                              onClick={handleForgotPasscode}
                              className="text-[0.6875rem] font-medium text-muted-foreground underline hover:text-foreground transition-colors"
                            >
                              {t("set.forgotPw")}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[0.625rem] font-semibold text-muted-foreground uppercase tracking-wider block">
                          {t("set.yourPermNumber")}
                        </span>
                        <span className="font-mono text-base font-bold text-primary tracking-widest block mt-0.5">
                          {/* Never render the real key while hidden: the blur
                              overlay only hides it visually — the DOM (and
                              any script or screen reader) could still read it. */}
                          {showPermanentKey ? permanentKey : "••••••••-•••••••-•••••••"}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap gap-2 pt-2 border-t border-border/40">
                      <button
                        onClick={handleCopyPermanentKey}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 border border-primary/30 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        <Copy className="size-3.5" /> {t("set.copyPermKey")}
                      </button>
                      <button
                        onClick={handleCopyBackup}
                        className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-secondary border border-border px-3 py-2 text-xs font-semibold text-secondary-foreground hover:bg-muted transition-colors"
                      >
                        <Download className="size-3.5" /> {t("set.copyBackup")}
                      </button>
                    </div>
                  </div>
                </div>

                {/* ACCESS ON ANOTHER DEVICE / RESTORE ACCOUNT SECTION */}
                <div className="border-t border-border pt-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">{t("set.restoreTitle")}</h3>
                      <p className="text-xs text-muted-foreground">{t("set.restoreSub")}</p>
                    </div>
                    <button
                      onClick={() => setShowRestoreForm(!showRestoreForm)}
                      className="rounded-xl bg-secondary border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors shrink-0"
                    >
                      {showRestoreForm ? t("set.cancel") : t("set.enterKey")}
                    </button>
                  </div>

                  {showRestoreForm && (
                    <div className="mt-3.5 space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
                      <label
                        htmlFor="restore-access-key"
                        className="block text-xs font-medium text-foreground"
                      >
                        {t("set.restoreLabel1")}
                      </label>
                      <input
                        id="restore-access-key"
                        type="text"
                        value={restoreInput}
                        onChange={(e) => setRestoreInput(e.target.value)}
                        placeholder={t("set.restorePh1")}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <label className="block text-xs font-medium text-foreground">
                        {t("set.restoreLabel2")}{" "}
                        <span className="text-muted-foreground">{t("set.optional")}</span>:
                      </label>
                      <input
                        type="text"
                        value={restoreToken}
                        onChange={(e) => setRestoreToken(e.target.value)}
                        placeholder={t("set.restorePh2")}
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <p className="text-[0.625rem] leading-relaxed text-muted-foreground">
                        {t("set.restoreHint")}
                      </p>
                      <button
                        onClick={handleRestoreAccount}
                        disabled={isRestoring}
                        className="w-full rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity shadow-sm disabled:opacity-50"
                      >
                        {isRestoring ? t("set.syncing") : t("set.accessLoad")}
                      </button>
                    </div>
                  )}
                </div>

                {/* QR DEVICE LINK — direction follows the device: a phone
                    SCANS the computer's code, a computer only DISPLAYS one. */}
                {canScan ? (
                  <div className="border-t border-border pt-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-foreground">
                          {t("set.linkComputer")}
                        </h3>
                        <p className="text-xs text-muted-foreground">{t("set.linkComputerSub")}</p>
                      </div>
                      <button
                        onClick={() => setShowScanQr(true)}
                        className="flex shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        <Link2 className="size-3.5" /> {t("set.scanQr")}
                      </button>
                    </div>
                    <p className="mt-2 text-[0.625rem] leading-relaxed text-muted-foreground">
                      {t("set.scanQrHint")}
                    </p>
                  </div>
                ) : (
                  <div className="border-t border-border pt-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-foreground">{t("set.linkPhone")}</h3>
                        <p className="text-xs text-muted-foreground">{t("set.linkPhoneSub")}</p>
                      </div>
                      <button
                        onClick={() => setShowLinkQr(true)}
                        className="flex shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        <QrCode className="size-3.5" /> {t("set.showQrBtn")}
                      </button>
                    </div>
                    <p className="mt-2 text-[0.625rem] leading-relaxed text-muted-foreground">
                      {t("set.showQrHint")}
                    </p>
                  </div>
                )}

                {/* LINKED DEVICES — remote logout for QR-linked computers */}
                <div className="border-t border-border pt-5">
                  <h3 className="text-sm font-bold text-foreground">{t("set.linkedTitle")}</h3>
                  <p className="text-xs text-muted-foreground">{t("set.linkedSub")}</p>
                  <div className="mt-3 space-y-2">
                    {linkedLoading && (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span
                          className="size-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary"
                          role="status"
                          aria-label="Loading linked devices"
                        />
                        {t("set.loading")}
                      </div>
                    )}
                    {!linkedLoading && linkedDevices.length === 0 && (
                      <p className="rounded-xl border border-dashed border-border p-3 text-[0.6875rem] leading-relaxed text-muted-foreground">
                        {t("set.linkedEmpty")}
                      </p>
                    )}
                    {!linkedLoading &&
                      linkedDevices.map((device) => (
                        <div
                          key={device.device_id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {device.device_name}
                            </p>
                            <p className="text-[0.625rem] text-muted-foreground">
                              {t("set.lastActive").replace(
                                "{when}",
                                lastActiveLabel(device.last_seen_at),
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRevokeLinked(device)}
                            className={`shrink-0 rounded-lg px-3 py-1.5 text-[0.6875rem] font-bold transition-colors ${
                              confirmRevokeId === device.device_id
                                ? "bg-destructive text-destructive-foreground"
                                : "border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
                            }`}
                          >
                            {confirmRevokeId === device.device_id
                              ? t("set.tapConfirm")
                              : t("set.logout")}
                          </button>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <button
                    onClick={handleRegenerateId}
                    className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive hover:bg-destructive/20 transition-colors w-full justify-center"
                  >
                    <RefreshCw className="size-4" /> {t("set.regenId")}
                  </button>
                </div>

                {/* THIS DEVICE IS LINKED — local logout for the QR-linked computer */}
                {linkedFlag && (
                  <div className="border-t border-border pt-4">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3.5 bg-muted/20">
                      <div className="pr-3">
                        <p className="text-xs font-semibold text-foreground">
                          {t("set.linkedHere")}
                        </p>
                        <p className="text-[0.6875rem] text-muted-foreground">
                          {t("set.linkedHereSub")}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSelfLogout()}
                        className={`shrink-0 rounded-lg px-3 py-2 text-[0.6875rem] font-bold transition-colors ${
                          confirmSelfLogout
                            ? "bg-destructive text-destructive-foreground"
                            : "border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
                        }`}
                      >
                        {confirmSelfLogout ? t("set.confirmBtn") : t("set.logout")}
                      </button>
                    </div>
                  </div>
                )}

                {/* SHARED-DEVICE SAFETY */}
                <div className="border-t border-border pt-4 space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-border p-3.5 bg-muted/20">
                    <div className="pr-3">
                      <p className="text-xs font-semibold text-foreground">
                        {t("set.sharedTitle")}
                      </p>
                      <p className="text-[0.625rem] text-muted-foreground">{t("set.sharedSub")}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ephemeral}
                      aria-label="Forget identity when the tab closes"
                      onClick={() => {
                        const next = !ephemeral;
                        setEphemeralDevice(next);
                        setEphemeral(next);
                        toast.success(next ? "Shared-device mode on" : "Shared-device mode off", {
                          description: next
                            ? "This browser will forget your identity when the tab closes."
                            : "Your identity stays on this device.",
                        });
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        ephemeral ? "bg-primary" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          ephemeral ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {/* BLOCKED PEOPLE — device-local list; one tap to undo. */}
                  {Object.keys(blockedUsers).length > 0 && (
                    <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                      <p className="text-xs font-semibold text-foreground">
                        {t("set.blockedTitle").replace(
                          "{n}",
                          String(Object.keys(blockedUsers).length),
                        )}
                      </p>
                      <p className="mt-0.5 text-[0.625rem] text-muted-foreground">
                        {t("set.blockedSub")}
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {Object.entries(blockedUsers).map(([id, entry]) => (
                          <li
                            key={id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-background px-2.5 py-1.5 ring-1 ring-input"
                          >
                            <span className="min-w-0 truncate text-xs font-medium">
                              {entry.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                unblockUser(id);
                                toast.success(`Unblocked ${entry.name}`);
                              }}
                              className="shrink-0 rounded-lg px-2 py-1 text-[0.625rem] font-semibold text-primary hover:bg-secondary"
                            >
                              {t("set.unblock")}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <button
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: "Erase this device's identity?",
                        message: "You will need your permanent key to get back in.",
                        confirmLabel: "Erase",
                        destructive: true,
                      });
                      if (!ok) return;
                      forgetIdentity();
                      hydrate();
                      toast.success("This device forgotten", {
                        description:
                          "A fresh identity was created. Your key still works elsewhere.",
                      });
                      onClose();
                    }}
                    className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive hover:bg-destructive/20 transition-colors w-full justify-center"
                  >
                    <Trash2 className="size-4" /> {t("set.eraseIdentity")}
                  </button>

                  {/* Gap #12: permanent — this device AND the server.
                      Two-step confirm, same pattern as Log out above. */}
                  <div className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
                    <p className="text-xs font-semibold text-destructive">{t("set.delAcct")}</p>
                    <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
                      {t("set.delAcctSub1")}
                      <span className="font-semibold text-foreground">{t("set.delAcctSub2")}</span>
                      {t("set.delAcctSub3")}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAccount()}
                      disabled={deleteBusy}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-destructive px-4 py-2.5 text-xs font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:opacity-60"
                    >
                      <Trash2 className="size-4" />
                      {deleteBusy
                        ? t("set.delBusy")
                        : confirmDeleteAcct
                          ? t("set.delTapAgain")
                          : t("set.delAcct")}
                    </button>
                  </div>

                  {/* Gap C: App Lock — a passcode gate at launch, plus a
                      duress code that opens a decoy instead of real chats. */}
                  <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
                    <p className="text-xs font-semibold text-foreground">{t("set.lockTitle")}</p>
                    <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
                      {t("set.lockSub")}
                    </p>
                    {!lockOn ? (
                      <div className="space-y-2">
                        <input
                          type="password"
                          value={lockPrimary}
                          onChange={(e) => setLockPrimary(e.target.value)}
                          placeholder={t("set.lockPwPh")}
                          aria-label="App lock passcode"
                          autoComplete="new-password"
                          maxLength={64}
                          className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                        <input
                          type="password"
                          value={lockDuress}
                          onChange={(e) => setLockDuress(e.target.value)}
                          placeholder={t("set.duressPh")}
                          aria-label="Duress passcode"
                          autoComplete="new-password"
                          maxLength={64}
                          className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSetupLock()}
                          disabled={lockBusy}
                          className="w-full rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          {lockBusy ? t("set.turningOn") : t("set.turnOnLock")}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="rounded-lg bg-primary/10 px-2.5 py-1.5 text-[0.6875rem] font-semibold text-primary">
                          {t("set.lockOnMsg")}
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            value={lockCurrent}
                            onChange={(e) => setLockCurrent(e.target.value)}
                            placeholder={t("set.curPw")}
                            aria-label="Current app lock passcode"
                            autoComplete="current-password"
                            maxLength={64}
                            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                          <input
                            type="password"
                            value={lockNext}
                            onChange={(e) => setLockNext(e.target.value)}
                            placeholder={t("set.newPw")}
                            aria-label="New app lock passcode"
                            autoComplete="new-password"
                            maxLength={64}
                            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleChangeLock()}
                            disabled={lockBusy}
                            className="flex-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                          >
                            {lockBusy ? t("set.checking") : t("set.changePw")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirmRemoveLock) handleRemoveLock();
                              else setConfirmRemoveLock(true);
                            }}
                            onBlur={() => setConfirmRemoveLock(false)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              confirmRemoveLock
                                ? "border-destructive bg-destructive/10 text-destructive"
                                : "border-border text-foreground hover:bg-muted"
                            }`}
                          >
                            {confirmRemoveLock ? t("set.tapRemove") : t("set.removeLock")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* DATA RETENTION — the real policy (heymama.ts
                    RETENTION_MS) deletes everything after 7 days even with
                    auto-destruct "Off"; users were never told. One
                    plain-language card where privacy settings live. */}
                <div className="rounded-2xl border border-border bg-card p-4">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Shield className="size-3.5 text-primary" aria-hidden="true" />
                    {t("set.retTitle")}
                  </h4>
                  <p className="mt-1 text-[0.6875rem] text-muted-foreground">{t("set.retSub")}</p>
                </div>
              </div>
            )}

            {/* TAB 5: TIPS & SHORTCUTS */}
            {activeTab === "storage" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1 flex items-center gap-2">
                    <HardDrive className="size-4 text-primary" /> {t("set.storage")}
                  </h3>
                  <p className="text-xs text-muted-foreground">{t("set.storSub")}</p>
                </div>

                {storageInfo && storageInfo.quota > 0 ? (
                  <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-foreground">{t("set.storInUse")}</span>
                      <span className="text-muted-foreground">
                        {t("set.storOf")
                          .replace("{used}", formatBytes(storageInfo.usage))
                          .replace("{total}", formatBytes(storageInfo.quota))}
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-valuenow={Math.round(storageRatio * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="App storage used"
                    >
                      <div
                        className={`h-full rounded-full transition-all ${
                          storageRatio >= 0.85 ? "bg-amber-500" : "bg-primary"
                        }`}
                        style={{ width: `${Math.max(2, storageRatio * 100).toFixed(1)}%` }}
                      />
                    </div>
                    <p className="text-[0.6875rem] text-muted-foreground">{t("set.storCap")}</p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("set.storNoMeasure")}</p>
                )}

                <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
                  <div>
                    <h4 className="text-xs font-bold text-foreground">
                      {t("set.clearCacheTitle")}
                    </h4>
                    <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                      {t("set.clearCacheSub")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void clearAppCache()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <Trash2 className="size-3.5" /> {t("set.clearCacheBtn")}
                    </button>
                    {cacheCleared && (
                      <span className="text-[0.6875rem] font-semibold text-emerald-400">
                        {t("set.cacheDone")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1 rounded-2xl border border-border bg-card p-4">
                  <h4 className="text-xs font-bold text-foreground">{t("set.mediaMgr")}</h4>
                  <p className="text-[0.6875rem] text-muted-foreground">{t("set.mediaMgrSub")}</p>
                </div>
              </div>
            )}
            {activeTab === "language" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-foreground mb-1 flex items-center gap-2">
                    <Languages className="size-4 text-primary" /> {t("set.langTitle")}
                  </h3>
                  <p className="text-xs text-muted-foreground mb-3">{t("set.langDesc")}</p>
                  <div role="radiogroup" aria-label={t("set.langTitle")} className="space-y-2">
                    {APP_LANGUAGES.map((lang) => {
                      const active = getAppLang() === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setAppLang(lang.code)}
                          className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm font-semibold transition-all ${
                            active
                              ? "border-primary bg-primary/10 text-foreground"
                              : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                          }`}
                        >
                          <span
                            className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border"
                            }`}
                          >
                            {active && <Check className="size-3" />}
                          </span>
                          {lang.native}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[0.6875rem] text-muted-foreground">{t("set.langNote")}</p>
                </div>
              </div>
            )}
            {activeTab === "help" && (
              <div className="space-y-4 p-1">
                <div>
                  <h3 className="text-sm font-bold text-foreground">{t("set.tips")}</h3>
                  <p className="text-[0.6875rem] text-muted-foreground">{t("set.tipsSub")}</p>
                </div>
                {[
                  {
                    title: t("set.tipS1"),
                    icon: Keyboard,
                    items: [
                      [t("set.t1k"), t("set.t1v")],
                      [t("set.t2k"), t("set.t2v")],
                      [t("set.t3k"), t("set.t3v")],
                      [t("set.t4k"), t("set.t4v")],
                      [t("set.t5k"), t("set.t5v")],
                      [t("set.t6k"), t("set.t6v")],
                      [t("set.t7k"), t("set.t7v")],
                      [t("set.t8k"), t("set.t8v")],
                      [t("set.t9k"), t("set.t9v")],
                      [t("set.t10k"), t("set.t10v")],
                      [t("set.t11k"), t("set.t11v")],
                      [t("set.t12k"), t("set.t12v")],
                      [t("set.t13k"), t("set.t13v")],
                      [t("set.t14k"), t("set.t14v")],
                      [t("set.t15k"), t("set.t15v")],
                      [t("set.t16k"), t("set.t16v")],
                      [t("set.t17k"), t("set.t17v")],
                      [t("set.t18k"), t("set.t18v")],
                      [t("set.t19k"), t("set.t19v")],
                      [t("set.t20k"), t("set.t20v")],
                    ],
                  },
                  {
                    title: t("set.tipS2"),
                    icon: MousePointerClick,
                    items: [
                      [t("set.t21k"), t("set.t21v")],
                      [t("set.t22k"), t("set.t22v")],
                      [t("set.t23k"), t("set.t23v")],
                      [t("set.t24k"), t("set.t24v")],
                      [t("set.t25k"), t("set.t25v")],
                      [t("set.t26k"), t("set.t26v")],
                      [t("set.t27k"), t("set.t27v")],
                      [t("set.t28k"), t("set.t28v")],
                      [t("set.t29k"), t("set.t29v")],
                      [t("set.t30k"), t("set.t30v")],
                    ],
                  },
                  {
                    title: t("set.tipS3"),
                    icon: BookOpen,
                    items: [
                      [t("set.t31k"), t("set.t31v")],
                      [t("set.t32k"), t("set.t32v")],
                      [t("set.t33k"), t("set.t33v")],
                      [t("set.t34k"), t("set.t34v")],
                      [t("set.t35k"), t("set.t35v")],
                      [t("set.t36k"), t("set.t36v")],
                      [t("set.t37k"), t("set.t37v")],
                      [t("set.t38k"), t("set.t38v")],
                      [t("set.t39k"), t("set.t39v")],
                      [t("set.t40k"), t("set.t40v")],
                    ],
                  },
                ].map((section) => (
                  <div
                    key={section.title}
                    className="rounded-xl border border-border bg-muted/20 p-3"
                  >
                    <p className="mb-2 flex items-center gap-2 text-xs font-bold text-primary">
                      <section.icon className="size-3.5" aria-hidden="true" />
                      {section.title}
                    </p>
                    <ul className="space-y-1.5">
                      {section.items.map(([key, what]) => (
                        <li
                          key={key}
                          className="flex items-center justify-between gap-3 text-[0.6875rem]"
                        >
                          <span className="min-w-0 text-muted-foreground">{what}</span>
                          <kbd className="shrink-0 rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[0.625rem] font-bold text-foreground">
                            {key}
                          </kbd>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}

                <DiagnosticsCard />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-6 py-3 bg-muted/20">
          <span className="text-[0.6875rem] text-muted-foreground font-medium">
            HeyMamaEy UI/UX v2.5
          </span>
          <button
            onClick={onClose}
            className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
          >
            {t("set.done")}
          </button>
        </div>
      </div>

      {showScanQr && <ScanLinkModal onClose={() => setShowScanQr(false)} />}
      {showLinkQr && <DeviceLinkModal onClose={() => setShowLinkQr(false)} />}
    </div>
  );
}

/**
 * Help tab: one-click copy of the client error buffer (errorReport.ts)
 * plus environment context. The badge shows only when something actually
 * went wrong this session — a clean run copies a short all-clear report.
 */
function DiagnosticsCard() {
  const [copied, setCopied] = useState(false);
  const errorCount = getErrorEntries().length;

  const copyDiagnostics = async () => {
    const text = buildDiagnostics();
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // Insecure context / permission denied: fall back to a hidden
      // textarea + execCommand, which still works in WebViews.
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        ok = document.execCommand("copy");
        document.body.removeChild(area);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(t("set.diagFail"));
    }
  };

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-3">
      <p className="mb-1 flex items-center gap-2 text-xs font-bold text-primary">
        <Copy className="size-3.5" aria-hidden="true" />
        {t("set.diagTitle")}
        {hasErrorEntries() && (
          <span
            className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-destructive"
            title={`${errorCount} error${errorCount === 1 ? "" : "s"} captured this session`}
          >
            {errorCount}
          </span>
        )}
      </p>
      <p className="mb-2 text-[0.6875rem] text-muted-foreground">{t("set.diagSub")}</p>
      <button
        type="button"
        onClick={() => void copyDiagnostics()}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-secondary"
      >
        {copied ? (
          <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        {copied ? t("set.diagDone") : t("set.diagBtn")}
      </button>
    </div>
  );
}
