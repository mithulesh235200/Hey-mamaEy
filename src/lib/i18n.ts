/**
 * App language (i18n) — v1: English, Hindi, Tamil.
 *
 * Design notes:
 *  - t(key) is a plain dictionary lookup with English fallback, then the
 *    key itself. Call it directly in render — no hook needed, because
 *    switching languages reloads the app once (setAppLang below). The
 *    reload guarantees EVERY string flips together, including module-level
 *    constants (chat filter labels, theme names) that no re-render would
 *    otherwise reach.
 *  - The saved language is read at module scope, the same pattern the rest
 *    of the app uses for localStorage (drafts, density, text size), and is
 *    written to <html lang> so screen readers and browser translation
 *    behave correctly.
 *  - Hindi and Tamil live in i18n.hi.ts / i18n.ta.ts and load lazily, so
 *    English sessions never parse them. See ensureDict below.
 *  - Toasts and deep dialog copy stay English for now (main screens first);
 *    missing keys fall back to English automatically as we translate more.
 */

type AppLang = "en" | "hi" | "ta";

const LANG_KEY = "heymamaey.appLang.v1";

export const APP_LANGUAGES: readonly { code: AppLang; native: string }[] = [
  { code: "en", native: "English" },
  { code: "hi", native: "हिन्दी" },
  { code: "ta", native: "தமிழ்" },
] as const;

type Dict = Record<string, string>;

/* ------------------------------- English ------------------------------- */

const EN: Dict = {
  // common
  "common.offline": "Offline — showing saved chats. Sends will queue.",
  "common.settings": "Settings",
  "common.search": "Search",
  "common.use": "Use",
  "common.or": "or",
  "common.join": "Join",
  "common.new": "New",
  "common.openingSettings": "Opening settings…",

  // sidebar (desktop chat list + identity + create/join)
  "side.tagline": "Codes only. No phone, no email.",
  "side.searchChats": "Search all chats",
  "side.newBroadcast": "New broadcast",
  "side.markAllRead": "Mark all chats as read",
  "side.themeAccent": "Theme & Accent",
  "side.yourName": "Your name",
  "side.namePh": "Name shown in Spaces",
  "side.yourId": "Your ID",
  "side.copyId": "Copy My ID",
  "side.restore": "Restore an existing ID",
  "side.restorePh": "Access key or ID (XXXXX-… / MAMA-…)",
  "side.backupToken": "Backup token (optional)",
  "side.showQr": "Show QR Code — scan with your phone",
  "side.createSpace": "Create a Space",
  "side.quick": "⚡ Quick",
  "side.quickSub": "8-digit",
  "side.private": "🔒 Private",
  "side.privateSub": "secure",
  "side.joinExisting": "Join Existing Space",
  "side.meetSomeone": "Meet someone",
  "side.noChats": "No chats yet",
  "side.noChatsMatch": "No chats match",
  "side.archived": "Archived",
  "side.myRooms": "My Rooms",

  // shared create/join form
  "form.spaceName": "Space name (optional)",
  "form.roomPw": "Room password (optional, 4+ chars)",
  "form.joinCode": "8-digit or XXXX-XXXX-XXXX",
  "form.roomPwIf": "Room password (if protected)",

  // welcome panel (no chat selected)
  "welcome.title": "No Space selected",
  "welcome.body":
    "Create a Space to get a random Space Number, or type a friend's number to join their room instantly.",
  "welcome.pick": "Pick a chat to start",
  "welcome.kSearch": "Ctrl + K to search",
  "welcome.openMenu": "Open Spaces menu",

  // mobile home (chat list)
  "mob.start": "Start a conversation",
  "mob.identity": "Your private identity",
  "mob.privateId": "Your private ID",
  "mob.noteSelf": "Note to self",
  "mob.enterName": "Enter your name",
  "mob.appearance": "Appearance & preferences",
  "mob.spaces": "Spaces",
  "mob.people": "People",
  "mob.profile": "Profile",
  "mob.joinCodePh": "XXXX-XXXX-XXXX",

  // chat panel (composer, filters, banners)
  "chat.message": "Message...",
  "chat.editMsg": "Edit message...",
  "chat.readonly": "Read-only — only the host can post",
  "chat.slowMode": "Slow mode — wait {n}s",
  "chat.replying": "Replying to {name}...",
  "chat.offline": "You're offline — showing saved chats. Text will queue and send on reconnect.",
  "chat.voiceType": "Voice typing — speak to write",
  "chat.voiceStop": "Stop voice typing",
  "f.all": "All",
  "f.photos": "Photos",
  "f.videos": "Videos",
  "f.links": "Links",
  "f.docs": "Docs",

  // settings
  "set.theme": "Theme & Colors",
  "set.density": "Radio Layout",
  "set.audio": "Audio & Effects",
  "set.identity": "Identity & Code",
  "set.storage": "Storage",
  "set.tips": "Tips & Shortcuts",
  "set.language": "Language",
  "set.langTitle": "App language",
  "set.langDesc": "Choose the language for buttons, menus and screens.",
  "set.langNote":
    "Incoming messages are not translated automatically — use Translate on any message.",

  // key backup nudge
  "nudge.title": "Save your secret key",
  "nudge.body":
    "If you lose this device, this key is the only way to get your account back. Copy it from Settings → Identity & Code.",
  "nudge.open": "Open Settings",
  "nudge.later": "Later",

  // extras (verified strings on main screens)
  "set.header": "Interactive Settings",
  "set.headerSub": "Customize your theme, layout, sound, and mobile controls",
  "f.unread": "Unread",
  "side.meetSub": "Chat with a stranger on a topic",
  "mob.yourSpaces": "Your spaces",
  "mob.yourProfile": "Your profile",

  "common.noteSelf": "Note to self",
  "common.noteSelfSub": "Your private chat — links, lists, reminders",
  "common.clear": "Clear",
  "chat.searchSpace": "Search in this space...",
  "side.emptyBody": "Create a Space, or join one with a Space Number.",
  "side.noMatchFilter": "Nothing in the “{filter}” filter right now.",
  "side.everyArchived": "Everything is archived",
  "side.archivedHint": "Expand “Archived” above to open your hidden chats.",
  "side.lockedChats": "Locked chats",
  "side.unlock": "Unlock locked chats",
  "side.myRoomsSub": "Pinned & recently opened",
  "side.allChats": "All chats",
  "side.chat": "chat",
  "side.chats": "chats",

  "mob.setName": "Set your display name",
  "mob.startSub": "Create a private space or join with a code.",
  "mob.createSpaceLabel": "Create a space",
  "mob.joinSpaceLabel": "Join a space",
  "mob.quickFull": "⚡ Quick 8-digit",
  "mob.privateFull": "🔒 Private secure",
  "mob.creating": "Creating…",
  "mob.create": "Create",
  "mob.joining": "Joining…",
  "mob.join": "Join",
  "mob.recentSpaces": "Recent spaces",
  "mob.spaceOne": "1 space",
  "mob.spacesMany": "{n} spaces",
  "mob.emptyNoMatch": "No matching spaces",
  "mob.noFilterChats": "No “{filter}” chats",
  "mob.emptySpaces": "Your spaces will appear here",
  "mob.emptyTry": "Try another name or code.",
  "mob.emptyFilter": "Pick another filter to see more chats.",
  "mob.emptyCreate": "Create a space and share its code, or join someone with their code.",
  "mob.profileNote": "Only your chosen display name is shown in spaces.",
  "mob.displayName": "Display name",
  "mob.save": "Save",
  "mob.idShare":
    "Share it with friends. To restore on a new device you need your secret key from Settings.",
  "mob.copyId": "Copy ID",
  "mob.appearanceSub": "Theme, sound, privacy, and more",

  // approval to join (requester side)
  "ap.sent": "Request sent — the host must approve you.",
  "ap.waiting": "Waiting for approval",
  "ap.declined": "Request declined",
  "ap.cancel": "Cancel",
  "ap.dismiss": "Dismiss",
  "ap.tapWaiting": "The host hasn't approved you yet — you'll auto-join once they do.",
  "ap.joinedToast": "You're approved — joined {name}! 🎉",
  "ap.gone": "That space no longer exists.",
  "ap.requestFailed": "Couldn't send your request — try again.",

  /* ---------------- Settings body (every tab) ---------------- */

  // shared buttons
  "set.done": "Done",
  "set.cancel": "Cancel",
  "set.save": "Save",
  "set.removeBtn": "Remove",
  "set.loading": "Loading…",
  "set.back": "Back",

  // appearance tab
  "set.themeVibe": "Select Theme Vibe",
  "set.themeVibeSub": "Choose an interactive theme palette for desktop & mobile.",
  "set.accentTitle": "Accent Color Swatches",
  "set.accentSub": "Select interactive primary accent color highlights.",
  "theme.auto.label": "Auto Day & Night",
  "theme.auto.desc": "Light 7am–7pm, dark at night — switches itself",
  "theme.dark.label": "Midnight Dark",
  "theme.dark.desc": "Sleek deep dark mode for night focus",
  "theme.light.label": "Pure Light",
  "theme.light.desc": "Clean high-contrast daylight view",
  "theme.cyberpunk.label": "Cyberpunk Neon",
  "theme.cyberpunk.desc": "High-contrast neon pink & purple vibe",
  "theme.sunset.label": "Sunset Gold",
  "theme.sunset.desc": "Warm amber & golden glow theme",
  "theme.ocean.label": "Deep Ocean",
  "theme.ocean.desc": "Vibrant aquatic blue & teal glow",
  "theme.auto.short": "Auto",
  "theme.dark.short": "Midnight",
  "theme.light.short": "Light",
  "theme.cyberpunk.short": "Cyberpunk",
  "theme.sunset.short": "Sunset",
  "theme.ocean.short": "Ocean",
  "accent.cyan": "Cyan",
  "accent.emerald": "Emerald",
  "accent.violet": "Violet",
  "accent.gold": "Gold",
  "accent.rose": "Rose",
  "side.accentTip": "Accent: {name}",

  // layout tab
  "set.densityTitle": "Interactive Viewport Density",
  "set.densitySub": "Adjust spacing and layout scaling across devices.",
  "set.comfortable": "Comfortable Mode",
  "set.comfortableSub": "Generous spacing, larger message bubbles, relaxed view",
  "set.compact": "Compact Mode",
  "set.compactSub": "High information density, slim message paddings",
  "set.textSize": "Text size",
  "set.textSizeSub": "Scales chat text, menus, sidebar and composer together.",
  "set.ts.sm": "Small",
  "set.ts.md": "Medium",
  "set.ts.lg": "Large",
  "set.ts.xl": "Extra large",
  "set.mobileExp": "Mobile Experience",
  "set.mobileBar": "Mobile Bottom Quick Bar",
  "set.mobileBarSub": "Show quick navigation buttons on mobile screens",

  // audio tab
  "set.audioTitle": "Sound & Audio Feedback",
  "set.audioSub":
    "Configure message chimes and interactive soundboard effects. Call audio stays controlled by your device.",
  "set.sfx": "Interactive Soundboard Effects",
  "set.sfxSub": "Play chimes for sent and received messages and soundboard effects",
  "set.typingInd": "Real-Time Typing Indicators",
  "set.typingIndSub": "Broadcast typing status when writing text",
  "set.msgNotif": "Message notifications",
  "set.msgNotifSub":
    "Show device notifications when new messages arrive while HeyMamaEy is in the background. Muting a space from its chat menu silences it everywhere — even when the app is closed.",
  "set.quietHours": "🌙 Quiet hours",
  "set.quietSub":
    "Silence every notification in this window — even pushes while the app is closed. Uses this device's time.",
  "set.from": "From",
  "set.to": "To",
  "set.quietNow": "🔕 Quiet right now",
  "set.away": "📭 Away message",
  "set.awaySub":
    "While it's on, the first new message from each person gets one automatic reply from you — a normal message in the chat. Needs the app open in a tab somewhere.",
  "set.awayPh": "In class till 3 — I'll reply later 🙏",
  "set.away1h": "1 hour",
  "set.away6pm": "Till 6 PM",
  "set.awayManual": "Until I turn it off",
  "set.awayOnOff": "On — replying until you turn it off. Each person hears from you once.",
  "set.awayOnAt": "On — replying until {time}. Each person hears from you once.",
  "set.awayExpired": "Expired — switch it on again for a fresh session.",
  "set.awayOff": "Off. Turn it on before you go busy.",

  // account tab — profile photo & display name
  "set.photoTitle": "Your Profile Photo",
  "set.photoSub":
    "Friends see this in their chat list. It belongs to your account, so it follows you to every device you link.",
  "set.photoSaving": "Saving…",
  "set.photoChange": "Change photo",
  "set.photoChoose": "Choose photo",
  "set.nameTitle": "Your Anonymous Display Name",
  "set.nameSub": "Visible to other users inside shared Spaces.",
  "set.namePh": "Enter display name...",
  "set.aboutTitle": "Your About",
  "set.aboutSub": "A short line your friends see on your chat info screen.",
  "set.aboutPh": "Available, busy, or a quick hello...",

  // account tab — privacy toggles
  "set.readReceipts": "Send read receipts",
  "set.readReceiptsSub":
    "Others can see when you've read their messages (Message Info). Turn it off to stay “Sent” only — your own chat badge still clears normally.",
  "set.dataSaver": "Media auto-download",
  "set.dataSaverSub":
    "Choose when photos and videos download by themselves. Held media shows a “Tap to load” box, and videos wait for the play button.",
  "set.autoDlAlways": "Always",
  "set.autoDlWifi": "Wi-Fi only",
  "set.autoDlNever": "Never",
  "set.linkPrev": "Link previews",
  "set.linkPrevSub":
    "When on, links show a title, description and thumbnail (fetched once per link). When off, links stay plain text and nothing is fetched.",

  // account tab — identity code & permanent key
  "set.idCode": "Anonymous Identity Code",
  "set.idCodeSub": "Your unique local cryptographic identifier.",
  "set.copyCode": "Copy Code",
  "set.keyTitle": "Permanent Secret Access Key",
  "set.keySub":
    "Your permanent secret access number. Use this number to access your account & data on any device.",
  "set.hideKey": "Hide Key",
  "set.revealKey": "Reveal Key",
  "set.keyHidden": "Permanent Secret Key Hidden",
  "set.setRevealPw": "Set a reveal passcode",
  "set.enterPw": "Enter your passcode",
  "set.pwProtects": "This passcode protects your key on this device.",
  "set.keyNeverShare": "Never share your secret access key with anyone.",
  "set.revealPermanent": "Reveal Permanent Key",
  "set.newPwPh": "New passcode (4+ chars)",
  "set.repeatPwPh": "Repeat passcode",
  "set.pwPh": "Passcode",
  "set.setting": "Setting…",
  "set.setPw": "Set Passcode",
  "set.checking": "Checking…",
  "set.unlockKey": "Unlock Key",
  "set.forgotPw": "Forgot passcode?",
  "set.pwNoMatch": "Passcodes don't match.",
  "set.pwEnter": "Enter your passcode.",
  "set.pwWrong": "Incorrect passcode.",
  "set.yourPermNumber": "Your Permanent Access Number",
  "set.copyPermKey": "Copy Permanent Key",
  "set.copyBackup": "Copy Full Backup Payload",

  // account tab — restore on another device
  "set.restoreTitle": "Access Account on Another Device",
  "set.restoreSub":
    "Enter your permanent access key to switch or restore identity & data on this device.",
  "set.enterKey": "Enter Key",
  "set.restoreLabel1": "1 — Permanent Access Key (e.g. A1B2C-D3E4F-5G6H7-J8K9M):",
  "set.restorePh1": "XXXXX-XXXXX-XXXXX-XXXXX (or legacy 8492-3841-9021)",
  "set.restoreLabel2": "2 — Encrypted Backup Token",
  "set.optional": "(optional)",
  "set.restorePh2": "HEYMAMA_KEY2_… (or legacy HEYMAMA_KEY_…)",
  "set.restoreHint":
    "Encrypted backups (HEYMAMA_KEY2_) only open with the matching access key — paste the key above and the token here. A legacy HEYMAMA_KEY_ token is self-contained and can go in either field.",
  "set.syncing": "Syncing Spaces & Chats...",
  "set.accessLoad": "Access Account & Load Data",

  // account tab — QR link + linked devices
  "set.linkComputer": "Link a computer",
  "set.linkComputerSub": "Scan the QR code shown on your computer to open your chats there.",
  "set.scanQr": "Scan QR",
  "set.scanQrHint":
    "Only scan codes you trust — scanning shares this device's account with the screen showing the code.",
  "set.linkPhone": "Link your phone",
  "set.linkPhoneSub":
    "Show a QR code here, then scan it with your phone to open your chats on this screen.",
  "set.showQrBtn": "Show QR",
  "set.showQrHint":
    "The code only lasts 2 minutes and carries no secret — your phone does the sending.",
  "set.linkedTitle": "Linked devices",
  "set.linkedSub": "Computers you linked with a QR code. Log them out anytime.",
  "set.linkedEmpty":
    "No linked devices yet — open the app on your computer, choose “Show QR Code”, then scan it here.",
  "set.lastActive": "Last active {when}",
  "set.justNow": "just now",
  "set.mAgo": "{n}m ago",
  "set.hAgo": "{n}h ago",
  "set.dAgo": "{n}d ago",
  "set.tapConfirm": "Tap to confirm",
  "set.logout": "Log out",
  "set.regenId": "Regenerate Random Identity",
  "set.linkedHere": "This device is linked",
  "set.linkedHereSub": "Signed in by QR scan. Logging out removes its access to your chats.",
  "set.confirmBtn": "Confirm",

  // account tab — shared device, blocked, erase, delete
  "set.sharedTitle": "Shared device — forget me on close",
  "set.sharedSub":
    "Erases this browser's identity key when the tab closes. Turn on for public or shared computers.",
  "set.blockedTitle": "🚫 Blocked people ({n})",
  "set.blockedSub":
    "Their messages are hidden everywhere and they can't reach you. Only on this device.",
  "set.unblock": "Unblock",
  "set.eraseIdentity": "Erase identity from this device",
  "set.delAcct": "Delete account",
  "set.delAcctSub1": "Erases this identity on this device ",
  "set.delAcctSub2": "and on the server",
  "set.delAcctSub3":
    ": the rooms you own, your messages, your memberships and your secret key are deleted forever. Your old backup key stops working. This cannot be undone.",
  "set.delBusy": "Deleting account…",
  "set.delTapAgain": "Tap again to delete forever",

  // account tab — app lock
  "set.lockTitle": "🔒 App lock",
  "set.lockSub":
    "Asks for a passcode every time the app opens on this device. A second duress passcode opens a brand-new empty app instead of your real chats — useful if someone takes the device from you. Recover anytime with your permanent access key.",
  "set.lockPwPh": "Passcode (4+ chars)",
  "set.duressPh": "Duress passcode (different)",
  "set.turningOn": "Turning on…",
  "set.turnOnLock": "Turn on app lock",
  "set.lockOnMsg": "🔒 On — you'll enter your passcode the next time this app opens.",
  "set.curPw": "Current passcode",
  "set.newPw": "New passcode",
  "set.changePw": "Change passcode",
  "set.tapRemove": "Tap again to remove",
  "set.removeLock": "Remove lock",

  // account tab — retention notice (the real policy lives in heymama.ts
  // RETENTION_MS: "off" still means a 7-day global default)
  "set.retTitle": "Data retention",
  "set.retSub":
    "Chats auto-delete after 7 days by default — even with auto-destruct Off. A Space can go shorter (24h) or longer (30d) from the ⏱ menu in the chat header. Broadcast read receipts are kept for 7 days.",

  // storage tab
  "set.storSub": "What this device keeps for the app — and how to free space when it fills up.",
  "set.storInUse": "App storage in use",
  "set.storOf": "{used} of ~{total}",
  "set.storCap":
    "The browser caps how much an app may use. When it's full, drafts and scheduled messages can silently stop saving.",
  "set.storNoMeasure": "This browser can't measure app storage.",
  "set.clearCacheTitle": "Clear cached files",
  "set.clearCacheSub":
    "Removes downloaded media and cached link previews. Your messages, photos you sent, drafts and settings are never touched — media re-downloads the next time you open it.",
  "set.clearCacheBtn": "Clear cache",
  "set.cacheDone": "Done — space freed.",
  "set.mediaMgr": "Bigger files: media manager",
  "set.mediaMgrSub":
    "Open a chat → gallery icon at the top → “Space Media & Storage Manager” to review photos and files chat by chat.",

  // tips tab
  "set.tipsSub": "Every gesture and key the app knows — try a few.",
  "set.diagTitle": "Diagnostics",
  "set.diagSub":
    "Something broken? Copy a report with this device, browser and any recent errors — paste it into your bug report.",
  "set.diagBtn": "Copy diagnostics",
  "set.diagDone": "Copied",
  "set.diagFail": "Couldn't copy — your browser blocked the clipboard.",
  "set.tipS1": "In the message box",
  "set.tipS2": "On a message",
  "set.tipS3": "In the chat list",
  "set.t1k": "Type /",
  "set.t1v": "Quick replies pop up — pick one to drop it in",
  "set.t2k": "Type /roll",
  "set.t2v": "🎲 Dice, 🪙 coin flips and /pick — try it",
  "set.t3k": "Type @",
  "set.t3v": "Mention someone by name",
  "set.t4k": "Type @everyone",
  "set.t4v": "Ping the whole group at once",
  "set.t5k": "Press ↑",
  "set.t5v": "Edit your last message",
  "set.t6k": "Ctrl / ⌘ + K",
  "set.t6v": "Search chats and messages",
  "set.t7k": "Esc",
  "set.t7v": "Close menus, search, and popups",
  "set.t8k": "Paste an image",
  "set.t8v": "Sends it straight to the chat",
  "set.t9k": "Drop files on the window",
  "set.t9v": "Attaches them right away",
  "set.t10k": "🎤 Captions",
  "set.t10v": "Type by speaking (voice typing)",
  "set.t11k": "Clock",
  "set.t11v": "Schedule once — or 🔁 repeat it every day",
  "set.t12k": "✏️ Doodle",
  "set.t12v": "Draw and send a picture",
  "set.t13k": "🖊️ Draw together",
  "set.t13v": "Draw live — they see every stroke",
  "set.t14k": "🎮 Play a game",
  "set.t14v": "Tic-tac-toe right in the chat",
  "set.t15k": "🎬 Watch together",
  "set.t15v": "Watch a YouTube video in sync",
  "set.t16k": "🎨 Draw & Guess",
  "set.t16v": "One draws, one guesses — live",
  "set.t17k": "Edit photo",
  "set.t17v": "Draw on a photo before sending",
  "set.t18k": "Share contact",
  "set.t18v": "Send a friend's card so others can add them",
  "set.t19k": "📍 Share live location",
  "set.t19v": "Your pin keeps moving until you stop it",
  "set.t20k": "Poll → 🎯 Quiz",
  "set.t20v": "Mark the one right answer",
  "set.t21k": "Swipe right",
  "set.t21v": "Reply to it",
  "set.t22k": "Swipe left",
  "set.t22v": "Select it",
  "set.t23k": "Double-tap",
  "set.t23v": "React with ❤️",
  "set.t24k": "Full-screen photo",
  "set.t24v": "Double-tap to zoom, drag to pan",
  "set.t25k": "Right-click",
  "set.t25v": "Copy, Reply, Select, Info…",
  "set.t26k": "Press and hold",
  "set.t26v": "Same menu on touch screens",
  "set.t27k": "Long-press an emoji",
  "set.t27v": "Pick a skin tone",
  "set.t28k": "Remind me",
  "set.t28v": "Set an ⏰ alarm that jumps to it",
  "set.t29k": "Hover a message",
  "set.t29v": "Quick ❤️ reaction bar pops up",
  "set.t30k": "Long message",
  "set.t30v": "Show more ⌄ expands it",
  "set.t31k": "Swipe a chat",
  "set.t31v": "Archive or delete it",
  "set.t32k": "Right-click / hold",
  "set.t32v": "Pin, mute, or delete it",
  "set.t33k": "📝 Note to self",
  "set.t33v": "Your private chat — links, lists, reminders",
  "set.t34k": "Volume 🔊",
  "set.t34v": "Custom sound for this chat",
  "set.t35k": "Palette 🎨",
  "set.t35v": "Custom bubble color",
  "set.t36k": "Pinned bar",
  "set.t36v": "Tap a pinned message to jump to it",
  "set.t37k": "Alt + ↑ / Alt + ↓",
  "set.t37v": "Switch chats without the mouse",
  "set.t38k": "Your profile photo",
  "set.t38v": "Settings → Account — yours syncs to friends",
  "set.t39k": "🤝 Meet someone",
  "set.t39v": "Find a stranger on a topic — no contacts needed",
  "set.t40k": "📭 Away message",
  "set.t40v": "Settings → Audio — the app answers while you're busy",

  // ---- Chat info dialog ----
  "info.title": "Chat info",
  "info.copyCode": "Copy chat code",
  "info.e2e": "🔒 E2E encrypted",
  "info.pwBadge": "🔑 Password protected",
  "info.encNote": "Messages are encrypted in your browser — the database only stores ciphertext.",
  "info.media": "Media",
  "info.sharedMedia": "Shared media",
  "info.members": "Members ({n})",
  "info.you": "You",
  "info.thisDevice": "this device",
  "info.online": "online",
  "info.onlyYou": "Only you here — share the code or invite link to bring people in.",
  "info.actions": "Actions",
  "info.unmute": "Unmute notifications",
  "info.mute": "Mute notifications",
  "info.shareChat": "Share chat (QR & invite link)",
  "info.export": "Export chat backup (.json)",
  "info.clearForMe": "Clear chat for me",
  "info.unblock": "Unblock {name}",
  "info.block": "Block {name}",

  // ---- People screen ----
  "people.shareNote": "Share once — friends add you, no links needed.",
  "people.copy": "Copy",
  "people.addTitle": "Add a friend",
  "people.addSub": "Scan their code or enter it once.",
  "people.myQr": "My QR",
  "people.nickname": "Nickname",
  "people.nicknamePh": "e.g. Amma",
  "people.idLabel": "Identity code",
  "people.add": "Add",
  "people.requestsCount": "Requests ({n})",
  "people.requestsSub": "Review who wants to chat with you.",
  "people.wantsChat": "Wants to start a chat",
  "people.accept": "Accept",
  "people.decline": "Decline",
  "people.title": "Your people",
  "people.friendOne": "1 friend",
  "people.friendsMany": "{n} friends",
  "people.emptyTitle": "No friends yet",
  "people.emptyBody": "Add someone with their identity code — chat ever after, no links.",
  "people.keyChanged": "⚠ Security key changed — confirm it's them",
  "people.keyVerified": "✓ Verified key {key}",
  "people.keyUnverified": "Key not verified yet",
  "people.renameTip": "Rename",
  "people.chatTip": "Chat",
  "people.inviteTip": "Send invite",
  "people.headerCount": "People ({n})",
  "people.copyCodeTip": "Copy your identity code",
  "people.codeSub": "Your code — share once",
  "people.scanTip": "Scan a friend's QR code to add them",
  "people.myQrTip": "Show your QR code so a friend can scan it",
  "people.keyChangedShort": "⚠ Key changed",
  "people.keyShort": "✓ {key}",
  "people.unverified": "Unverified",
  "people.invitePushTip": "Send invite push",

  // ---- Global search overlay ----
  "search.placeholder": "Search chats, people & messages",
  "search.close": "Close",
  "search.typeHint": "Type at least 2 characters to search your chats, people and messages.",
  "search.noResults": "No results for “{q}”.",
  "search.chats": "Chats",
  "search.messages": "Messages",
  "search.chatFallback": "Chat",
  "search.byDay": "Search by date",
  "search.clearDay": "Clear day",
  "event.title": "Create event",
  "event.nameLabel": "Title",
  "event.titlePh": "e.g. Birthday party",
  "event.date": "Date",
  "event.time": "Time",
  "event.place": "Place",
  "rsvp.going": "Going",
  "rsvp.maybe": "Maybe",
  "rsvp.cant": "Can't make it",

  // ---- Message context menu ----
  "msg.moreOptions": "More options (Copy, Star, Pin, Delete)",
  "msg.remindMe": "Remind me",
  "msg.remindCurrent": "Current: {when}",
  "msg.remindPing": "Ping me when it's time",
  "msg.preset15m": "In 15 minutes",
  "msg.preset1h": "In 1 hour",
  "msg.presetTomorrow": "Tomorrow 9:00",
  "msg.custom": "Custom",
  "msg.setReminder": "Set reminder",
  "msg.removeReminder": "Remove reminder",
  "voice.showText": "Show text",
  "voice.hideText": "Hide text",
  "voice.transcribing": "Transcribing…",
  "voice.fail": "Couldn't transcribe this voice note.",
  "voice.noSpeech": "No speech found.",
  "msg.translateTo": "Translate to",
  "msg.reportReason": "Report reason",
  "msg.reportSpam": "Spam or scam",
  "msg.reportAbuse": "Abuse or harassment",
  "msg.reportInappropriate": "Inappropriate content",
  "msg.reportOther": "Something else",
  "msg.copyText": "Copy text",
  "msg.translate": "Translate",
  "msg.translateAgain": "Translate again",
  "msg.translateToLine": "to {lang} · ",
  "msg.change": "Change",
  "msg.replyQuote": "Reply quote",
  "msg.select": "Select",
  "msg.info": "Message info",
  "msg.replyThread": "Reply in thread",
  "msg.star": "Star message",
  "msg.unstar": "Unstar message",
  "msg.pin": "Pin message",
  "msg.forward": "Forward",
  "msg.changeReminder": "Change reminder",
  "msg.readAloud": "Read aloud",
  "msg.block": "Block {name}",
  "msg.report": "Report",
  "msg.deleteForMe": "Delete for me",
  "msg.edit": "Edit",
  "msg.edited": "(edited)",
  "msg.deleteEveryone": "Delete for everyone",
};

/* -------------------------------- store -------------------------------- */

/**
 * English ships in the eager bundle; Hindi and Tamil load as their own
 * chunks the first time a session actually needs them (only one language is
 * ever live per session — switching reloads the app, see setAppLang). Until
 * a lazy dict lands, t() falls back to English and LANG_LOADED_EVENT lets
 * the tree re-render into the right language without a second reload.
 */
type DictBag = Partial<Record<AppLang, Dict>>;

const DICTS: DictBag = { en: EN };

/** Dispatched once a lazy dictionary has arrived (client only). */
export const LANG_LOADED_EVENT = "heymamaey:lang-loaded";

/** Start the chunk for a non-English language. Idempotent, client only. */
function ensureDict(lang: AppLang): void {
  if (lang === "en" || DICTS[lang] || typeof window === "undefined") return;
  const loader: Promise<Dict> =
    lang === "hi"
      ? import("./i18n.hi").then((mod) => mod.HI)
      : import("./i18n.ta").then((mod) => mod.TA);
  void loader.then((dict) => {
    DICTS[lang] = dict;
    window.dispatchEvent(new Event(LANG_LOADED_EVENT));
  });
}

let current: AppLang = "en";

function storedLang(): AppLang {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    if (raw === "hi" || raw === "ta" || raw === "en") return raw;
  } catch {
    /* storage blocked — English */
  }
  return "en";
}

function applyDocumentLang(): void {
  try {
    document.documentElement.lang = current;
  } catch {
    /* no DOM */
  }
}

// Picked up before the first client render, same module-scope pattern the
// rest of the app uses for localStorage-backed preferences.
if (typeof window !== "undefined") {
  current = storedLang();
  applyDocumentLang();
  // Warm the selected dictionary before React mounts so hydration almost
  // always finds it; the LANG_LOADED_EVENT covers the slow-network case.
  ensureDict(current);
}

export function getAppLang(): AppLang {
  return current;
}

/**
 * Switch the app language: persist it, fix <html lang>, then reload once
 * so every screen — including module-level label tables — flips together.
 */
export function setAppLang(next: AppLang): void {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    /* storage blocked — this session still switches */
  }
  applyDocumentLang();
  window.location.reload();
}

/** Translate a key: current language → English → the key itself. */
export function t(key: string): string {
  const dict = DICTS[current];
  // Missing dict (lazy chunk still in flight): start it, fall back to English.
  if (!dict) {
    ensureDict(current);
    return EN[key] ?? key;
  }
  return dict[key] ?? EN[key] ?? key;
}
