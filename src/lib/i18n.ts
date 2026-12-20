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

  // account tab — privacy toggles
  "set.readReceipts": "Send read receipts",
  "set.readReceiptsSub":
    "Others can see when you've read their messages (Message Info). Turn it off to stay “Sent” only — your own chat badge still clears normally.",
  "set.dataSaver": "Data saver",
  "set.dataSaverSub":
    "Chat photos show a “Tap to load” box instead of downloading themselves — handy on slow or limited networks. Videos only load when you press play.",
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
};

/* -------------------------------- Hindi -------------------------------- */

const HI: Dict = {
  "common.offline": "ऑफ़लाइन — सहेजी गई चैट दिख रही हैं। मैसेज कतार में जाएँगे।",
  "common.settings": "सेटिंग्स",
  "common.search": "खोजें",
  "common.use": "इस्तेमाल करें",
  "common.or": "या",
  "common.join": "जुड़ें",
  "common.new": "नया",
  "common.openingSettings": "सेटिंग्स खुल रही हैं…",

  "side.tagline": "सिर्फ़ कोड। कोई फ़ोन नहीं, कोई ईमेल नहीं।",
  "side.searchChats": "सभी चैट खोजें",
  "side.newBroadcast": "नया प्रसारण",
  "side.markAllRead": "सभी चैट पढ़ी हुई मार्क करें",
  "side.themeAccent": "थीम और एक्सेंट",
  "side.yourName": "आपका नाम",
  "side.namePh": "स्पेस में दिखने वाला नाम",
  "side.yourId": "आपकी ID",
  "side.copyId": "मेरी ID कॉपी करें",
  "side.restore": "मौजूदा ID वापस लाएँ",
  "side.restorePh": "एक्सेस कुंजी या ID (XXXXX-… / MAMA-…)",
  "side.backupToken": "बैकअप टोकन (वैकल्पिक)",
  "side.showQr": "QR कोड दिखाएँ — फ़ोन से स्कैन करें",
  "side.createSpace": "स्पेस बनाएँ",
  "side.quick": "⚡ तेज़",
  "side.quickSub": "8-अंकी",
  "side.private": "🔒 निजी",
  "side.privateSub": "सुरक्षित",
  "side.joinExisting": "मौजूदा स्पेस में शामिल हों",
  "side.meetSomeone": "किसी से मिलें",
  "side.noChats": "अभी कोई चैट नहीं",
  "side.noChatsMatch": "कोई चैट मेल नहीं खाती",
  "side.archived": "संग्रहित",
  "side.myRooms": "मेरे रूम",

  "form.spaceName": "स्पेस का नाम (वैकल्पिक)",
  "form.roomPw": "रूम पासवर्ड (वैकल्पिक, 4+ अक्षर)",
  "form.joinCode": "8-अंक या XXXX-XXXX-XXXX",
  "form.roomPwIf": "रूम पासवर्ड (अगर सुरक्षित है)",

  "welcome.title": "कोई स्पेस चुना नहीं गया",
  "welcome.body":
    "स्पेस बनाएँ और रैंडम स्पेस नंबर पाएँ, या दोस्त का नंबर डालकर उसके रूम में तुरंत जुड़ें।",
  "welcome.pick": "शुरू करने के लिए कोई चैट चुनें",
  "welcome.kSearch": "खोजने के लिए Ctrl + K",
  "welcome.openMenu": "स्पेस मेनू खोलें",

  "mob.start": "बातचीत शुरू करें",
  "mob.identity": "आपकी निजी पहचान",
  "mob.privateId": "आपका निजी ID",
  "mob.noteSelf": "खुद के लिए नोट",
  "mob.enterName": "अपना नाम डालें",
  "mob.appearance": "दिखावट और प्राथमिकताएँ",
  "mob.spaces": "स्पेस",
  "mob.people": "लोग",
  "mob.profile": "प्रोफ़ाइल",
  "mob.joinCodePh": "XXXX-XXXX-XXXX",

  "chat.message": "मैसेज...",
  "chat.editMsg": "मैसेज संपादित करें...",
  "chat.readonly": "केवल पढ़ने के लिए — सिर्फ़ होस्ट लिख सकता है",
  "chat.slowMode": "स्लो मोड — {n}s प्रतीक्षा करें",
  "chat.replying": "{name} को जवाब दे रहे हैं...",
  "chat.offline": "आप ऑफ़लाइन हैं — सहेजी गई चैट दिख रही हैं। टेक्स्ट कनेक्ट होने पर भेजा जाएगा।",
  "chat.voiceType": "वॉइस टाइपिंग — बोलकर लिखें",
  "chat.voiceStop": "वॉइस टाइपिंग रोकें",
  "f.all": "सभी",
  "f.photos": "फ़ोटो",
  "f.videos": "वीडियो",
  "f.links": "लिंक",
  "f.docs": "दस्तावेज़",

  "set.theme": "थीम और रंग",
  "set.density": "लेआउट",
  "set.audio": "ऑडियो और इफ़ेक्ट",
  "set.identity": "पहचान और कोड",
  "set.storage": "स्टोरेज",
  "set.tips": "सुझाव और शॉर्टकट",
  "set.language": "भाषा",
  "set.langTitle": "ऐप की भाषा",
  "set.langDesc": "बटन, मेनू और स्क्रीन के लिए भाषा चुनें।",
  "set.langNote":
    "आने वाले मैसेज अपने आप अनुवादित नहीं होते — किसी भी मैसेज पर Translate इस्तेमाल करें।",

  "nudge.title": "अपनी सीक्रेट कुंजी सहेजें",
  "nudge.body":
    "अगर यह डिवाइस खो जाता है, तो यह कुंजी ही आपका अकाउंट वापस लाने का एकमात्र तरीका है। इसे सेटिंग्स → पहचान और कोड से कॉपी करें।",
  "nudge.open": "सेटिंग्स खोलें",
  "nudge.later": "बाद में",

  "set.header": "इंटरैक्टिव सेटिंग्स",
  "set.headerSub": "थीम, लेआउट, साउंड और मोबाइल नियंत्रण अनुकूलित करें",
  "f.unread": "पढ़ी नहीं",
  "side.meetSub": "किसी विषय पर अजनबी से बात करें",
  "mob.yourSpaces": "आपके स्पेस",
  "mob.yourProfile": "आपकी प्रोफ़ाइल",

  "common.noteSelf": "खुद के लिए नोट",
  "common.noteSelfSub": "आपकी निजी चैट — लिंक, सूचियाँ, रिमाइंडर",
  "common.clear": "साफ़ करें",
  "chat.searchSpace": "इस स्पेस में खोजें...",
  "side.emptyBody": "स्पेस बनाएँ, या स्पेस नंबर से किसी में शामिल हों।",
  "side.noMatchFilter": "अभी “{filter}” फ़िल्टर में कुछ नहीं है।",
  "side.everyArchived": "सब कुछ संग्रहित है",
  "side.archivedHint": "अपनी छिपी चैट खोलने के लिए ऊपर “संग्रहित” खोलें।",
  "side.lockedChats": "लॉक की गई चैट",
  "side.unlock": "लॉक चैट अनलॉक करें",
  "side.myRoomsSub": "पिन किए और हाल ही में खोले गए",
  "side.allChats": "सभी चैट",
  "side.chat": "चैट",
  "side.chats": "चैट",

  "mob.setName": "अपना डिस्प्ले नाम सेट करें",
  "mob.startSub": "निजी स्पेस बनाएँ या कोड से जुड़ें।",
  "mob.createSpaceLabel": "स्पेस बनाएँ",
  "mob.joinSpaceLabel": "स्पेस में जुड़ें",
  "mob.quickFull": "⚡ तेज़ 8-अंकी",
  "mob.privateFull": "🔒 निजी सुरक्षित",
  "mob.creating": "बन रहा है…",
  "mob.create": "बनाएँ",
  "mob.joining": "जुड़ रहे हैं…",
  "mob.join": "जुड़ें",
  "mob.recentSpaces": "हाल के स्पेस",
  "mob.spaceOne": "1 स्पेस",
  "mob.spacesMany": "{n} स्पेस",
  "mob.emptyNoMatch": "कोई मेल खाता स्पेस नहीं",
  "mob.noFilterChats": "कोई “{filter}” चैट नहीं",
  "mob.emptySpaces": "आपके स्पेस यहाँ दिखेंगे",
  "mob.emptyTry": "कोई दूसरा नाम या कोड आज़माएँ।",
  "mob.emptyFilter": "और चैट देखने के लिए कोई दूसरा फ़िल्टर चुनें।",
  "mob.emptyCreate": "स्पेस बनाएँ और उसका कोड साझा करें, या किसी के कोड से जुड़ें।",
  "mob.profileNote": "स्पेस में सिर्फ़ आपका चुना गया डिस्प्ले नाम दिखता है।",
  "mob.displayName": "डिस्प्ले नाम",
  "mob.save": "सहेजें",
  "mob.idShare":
    "दोस्तों के साथ साझा करें। नए डिवाइस पर बहाल करने के लिए सेटिंग्स से अपनी सीक्रेट कुंजी चाहिए।",
  "mob.copyId": "ID कॉपी करें",
  "mob.appearanceSub": "थीम, साउंड, प्राइवेसी और बहुत कुछ",

  "ap.sent": "अनुरोध भेज दिया — होस्ट को आपको मंज़ूर करना होगा।",
  "ap.waiting": "मंज़ूरी का इंतज़ार है",
  "ap.declined": "अनुरोध अस्वीकार",
  "ap.cancel": "रद्द करें",
  "ap.dismiss": "हटाएँ",
  "ap.tapWaiting": "होस्ट ने अभी आपको मंज़ूर नहीं किया — मंज़ूरी मिलते ही आप अपने आप जुड़जाएँगे।",
  "ap.joinedToast": "आपको मंज़ूर मिल गई — {name} में शामिल हो गए! 🎉",
  "ap.gone": "वह स्पेस अब मौजूद नहीं है।",
  "ap.requestFailed": "अनुरोध नहीं भेजा जा सका — फिर कोशिश करें।",

  /* ---------------- Settings body (every tab) ---------------- */

  // shared buttons
  "set.done": "हो गया",
  "set.cancel": "रद्द करें",
  "set.save": "सहेजें",
  "set.removeBtn": "हटाएँ",
  "set.loading": "लोड हो रहा है…",
  "set.back": "वापस",

  // appearance tab
  "set.themeVibe": "थीम चुनें",
  "set.themeVibeSub": "डेस्कटॉप और मोबाइल के लिए इंटरैक्टिव थीम पैलेट चुनें।",
  "set.accentTitle": "एक्सेंट रंग",
  "set.accentSub": "इंटरैक्टिव प्राथमिक एक्सेंट रंग चुनें।",
  "theme.auto.label": "ऑटो दिन & रात",
  "theme.auto.desc": "सुबह 7 से शाम 7 हल्की, रात में गहरी — अपने आप बदलती है",
  "theme.dark.label": "मिडनाइट डार्क",
  "theme.dark.desc": "रात के लिए गहरा स्लीक डार्क मोड",
  "theme.light.label": "प्योर लाइट",
  "theme.light.desc": "साफ़ हाई-कॉन्ट्रास्ट दिन का नज़ारा",
  "theme.cyberpunk.label": "साइबरपंक नियॉन",
  "theme.cyberpunk.desc": "हाई-कॉन्ट्रास्ट नियॉन गुलाबी और बैंगनी वाइब",
  "theme.sunset.label": "सनसेट गोल्ड",
  "theme.sunset.desc": "गर्म अम्बर और सुनहरी चमक वाली थीम",
  "theme.ocean.label": "डीप ओशन",
  "theme.ocean.desc": "जीवंत जलीय नीली और टील चमक",
  "theme.auto.short": "ऑटो",
  "theme.dark.short": "मिडनाइट",
  "theme.light.short": "लाइट",
  "theme.cyberpunk.short": "साइबरपंक",
  "theme.sunset.short": "सनसेट",
  "theme.ocean.short": "ओशन",
  "accent.cyan": "सियान",
  "accent.emerald": "पन्ना",
  "accent.violet": "वायलेट",
  "accent.gold": "सोना",
  "accent.rose": "गुलाबी",
  "side.accentTip": "एक्सेंट: {name}",

  // layout tab
  "set.densityTitle": "स्क्रीन लेआउट घनत्व",
  "set.densitySub": "सभी डिवाइस पर स्पेसिंग और लेआउट स्केलिंग समायोजित करें।",
  "set.comfortable": "आरामदायक मोड",
  "set.comfortableSub": "खुली स्पेसिंग, बड़े मैसेज बबल, आरामदायक नज़ारा",
  "set.compact": "कॉम्पैक्ट मोड",
  "set.compactSub": "कम जगह में अधिक जानकारी, पतले मैसेज पैडिंग",
  "set.textSize": "टेक्स्ट का आकार",
  "set.textSizeSub": "चैट टेक्स्ट, मेनू, साइडबार और कंपोज़र साथ में स्केल करता है।",
  "set.ts.sm": "छोटा",
  "set.ts.md": "मध्यम",
  "set.ts.lg": "बड़ा",
  "set.ts.xl": "बहुत बड़ा",
  "set.mobileExp": "मोबाइल अनुभव",
  "set.mobileBar": "मोबाइल नीचे क्विक बार",
  "set.mobileBarSub": "मोबाइल स्क्रीन पर क्विक नेविगेशन बटन दिखाएँ",

  // audio tab
  "set.audioTitle": "साउंड और ऑडियो",
  "set.audioSub":
    "मैसेज चाइम्स और इंटरैक्टिव साउंडबोर्ड इफ़ेक्ट सेट करें। कॉल ऑडियो आपके डिवाइस के नियंत्रण में रहता है।",
  "set.sfx": "इंटरैक्टिव साउंडबोर्ड इफ़ेक्ट",
  "set.sfxSub": "भेजे और प्राप्त मैसेजों के लिए चाइम और साउंडबोर्ड इफ़ेक्ट बजाएँ",
  "set.typingInd": "रीयल-टाइम टाइपिंग इंडिकेटर",
  "set.typingIndSub": "टेक्स्ट लिखते समय टाइपिंग स्टेटस दिखाएँ",
  "set.msgNotif": "मैसेज सूचनाएँ",
  "set.msgNotifSub":
    "HeyMamaEy बैकग्राउंड में होने पर नए मैसेज आने पर डिवाइस सूचनाएँ दिखाएँ। चैट मेनू से किसी स्पेस को म्यूट करने पर वह हर जगह चुप हो जाता है — ऐप बंद होने पर भी।",
  "set.quietHours": "🌙 शांत घंटे",
  "set.quietSub": "इस समय हर सूचना चुप — ऐप बंद होने पर पुश भी। इस डिवाइस का समय उपयोग होता है।",
  "set.from": "से",
  "set.to": "तक",
  "set.quietNow": "🔕 अभी शांति",
  "set.away": "📭 दूर संदेश",
  "set.awaySub":
    "चालू रहने पर हर व्यक्ति का पहला नया मैसेज आपकी तरफ़ से एक स्वतः जवाब पाता है — चैट में एक सामान्य मैसेज। ऐप कहीं एक टैब में खुला रहना चाहिए।",
  "set.awayPh": "3 बजे तक क्लास में हूँ — बाद में जवाब दूँगा 🙏",
  "set.away1h": "1 घंटा",
  "set.away6pm": "शाम 6 बजे तक",
  "set.awayManual": "जब तक मैं बंद न करूँ",
  "set.awayOnOff": "चालू — जब तक आप बंद न करें, जवाब देंगे। हर व्यक्ति एक बार आपसे सुनेगा।",
  "set.awayOnAt": "चालू — {time} तक जवाब देंगे। हर व्यक्ति एक बार आपसे सुनेगा।",
  "set.awayExpired": "समाप्त — नया सत्र शुरू करने के लिए फिर चालू करें।",
  "set.awayOff": "बंद। व्यस्त जाने से पहले चालू कर लें।",

  // account tab — profile photo & display name
  "set.photoTitle": "आपकी प्रोफ़ाइल फ़ोटो",
  "set.photoSub":
    "दोस्त इसे अपनी चैट लिस्ट में देखते हैं। यह आपके अकाउंट से जुड़ी है, इसलिए हर लिंक किए डिवाइस पर साथ जाती है।",
  "set.photoSaving": "सहेज रहे हैं…",
  "set.photoChange": "फ़ोटो बदलें",
  "set.photoChoose": "फ़ोटो चुनें",
  "set.nameTitle": "आपका गुमनाम डिस्प्ले नाम",
  "set.nameSub": "साझा स्पेस के अंदर अन्य उपयोगकर्ताओं को दिखाई देता है।",
  "set.namePh": "डिस्प्ले नाम डालें...",

  // account tab — privacy toggles
  "set.readReceipts": "रीड रसीद भेजें",
  "set.readReceiptsSub":
    "दूसरे देख सकते हैं कि आपने उनके मैसेज पढ़ लिए (मैसेज इन्फ़ो)। इसे बंद करने पर सिर्फ़ “भेजा गया” दिखता है — आपका अपना चैट बैज वैसे ही साफ़ होता है।",
  "set.dataSaver": "डेटा सेवर",
  "set.dataSaverSub":
    "चैट फ़ोटो अपने आप डाउनलोड करने के बजाय “टैप करके लोड करें” बॉक्स दिखाती हैं — धीमे या सीमित नेटवर्क पर काम का। वीडियो सिर्फ़ प्ले दबाने पर लोड होते हैं।",
  "set.linkPrev": "लिंक प्रीव्यू",
  "set.linkPrevSub":
    "चालू होने पर लिंक में शीर्षक, विवरण और थंबनेल दिखता है (हर लिंक एक बार लोड)। बंद होने पर लिंक सादे टेक्स्ट रहते हैं, कुछ लोड नहीं होता।",

  // account tab — identity code & permanent key
  "set.idCode": "गुमनाम पहचान कोड",
  "set.idCodeSub": "आपका अनोखा स्थानीय क्रिप्टोग्राफ़िक पहचान।",
  "set.copyCode": "कोड कॉपी करें",
  "set.keyTitle": "स्थायी गुप्त एक्सेस कुंजी",
  "set.keySub":
    "आपकी स्थायी गुप्त एक्सेस संख्या। किसी भी डिवाइस पर अपना अकाउंट और डेटा खोलने के लिए इस संख्या का उपयोग करें।",
  "set.hideKey": "कुंजी छिपाएँ",
  "set.revealKey": "कुंजी दिखाएँ",
  "set.keyHidden": "स्थायी गुप्त कुंजी छिपी है",
  "set.setRevealPw": "रिवील पासकोड सेट करें",
  "set.enterPw": "अपना पासकोड डालें",
  "set.pwProtects": "यह पासकोड इस डिवाइस पर आपकी कुंजी की रक्षा करता है।",
  "set.keyNeverShare": "अपनी गुप्त एक्सेस कुंजी किसी के साथ साझा न करें।",
  "set.revealPermanent": "स्थायी कुंजी दिखाएँ",
  "set.newPwPh": "नया पासकोड (4+ अक्षर)",
  "set.repeatPwPh": "पासकोड दोबारा डालें",
  "set.pwPh": "पासकोड",
  "set.setting": "सेट हो रहा है…",
  "set.setPw": "पासकोड सेट करें",
  "set.checking": "जाँच रहे हैं…",
  "set.unlockKey": "कुंजी अनलॉक करें",
  "set.forgotPw": "पासकोड भूल गए?",
  "set.pwNoMatch": "पासकोड मेल नहीं खाते।",
  "set.pwEnter": "अपना पासकोड डालें।",
  "set.pwWrong": "ग़लत पासकोड।",
  "set.yourPermNumber": "आपकी स्थायी एक्सेस संख्या",
  "set.copyPermKey": "स्थायी कुंजी कॉपी करें",
  "set.copyBackup": "पूरा बैकअप कॉपी करें",

  // account tab — restore on another device
  "set.restoreTitle": "दूसरे डिवाइस पर अकाउंट खोलें",
  "set.restoreSub":
    "इस डिवाइस पर पहचान और डेटा बदलने या बहाल करने के लिए अपनी स्थायी एक्सेस कुंजी डालें।",
  "set.enterKey": "कुंजी डालें",
  "set.restoreLabel1": "1 — स्थायी एक्सेस कुंजी (जैसे A1B2C-D3E4F-5G6H7-J8K9M):",
  "set.restorePh1": "XXXXX-XXXXX-XXXXX-XXXXX (या पुराना 8492-3841-9021)",
  "set.restoreLabel2": "2 — एन्क्रिप्टेड बैकअप टोकन",
  "set.optional": "(वैकल्पिक)",
  "set.restorePh2": "HEYMAMA_KEY2_… (या पुराना HEYMAMA_KEY_…)",
  "set.restoreHint":
    "एन्क्रिप्टेड बैकअप (HEYMAMA_KEY2_) सिर्फ़ मेल खाती एक्सेस कुंजी से खुलते हैं — कुंजी ऊपर और टोकन यहाँ पेस्ट करें। पुराना HEYMAMA_KEY_ टोकन अपने आप में पूरा है, किसी भी फ़ील्ड में चलेगा।",
  "set.syncing": "स्पेस और चैट सिंक हो रहे हैं...",
  "set.accessLoad": "अकाउंट खोलें और डेटा लोड करें",

  // account tab — QR link + linked devices
  "set.linkComputer": "कंप्यूटर लिंक करें",
  "set.linkComputerSub": "कंप्यूटर पर दिखा QR कोड स्कैन करके वहाँ अपनी चैट खोलें।",
  "set.scanQr": "QR स्कैन करें",
  "set.scanQrHint":
    "सिर्फ़ भरोसेमंद कोड स्कैन करें — स्कैन करने पर यह डिवाइस का अकाउंट कोड दिखाने वाली स्क्रीन के साथ साझा होता है।",
  "set.linkPhone": "फ़ोन लिंक करें",
  "set.linkPhoneSub": "यहाँ QR कोड दिखाएँ, फिर फ़ोन से स्कैन करके इस स्क्रीन पर अपनी चैट खोलें।",
  "set.showQrBtn": "QR दिखाएँ",
  "set.showQrHint":
    "कोड सिर्फ़ 2 मिनट चलता है और उसमें कोई रहस्य नहीं — भेजने का काम आपका फ़ोन करता है।",
  "set.linkedTitle": "लिंक किए डिवाइस",
  "set.linkedSub": "QR कोड से लिंक किए कंप्यूटर। कभी भी लॉग आउट करें।",
  "set.linkedEmpty":
    "अभी कोई डिवाइस लिंक नहीं — कंप्यूटर पर ऐप खोलें, “QR कोड दिखाएँ” चुनें, फिर यहाँ स्कैन करें।",
  "set.lastActive": "आख़िरी बार {when}",
  "set.justNow": "अभी-अभी",
  "set.mAgo": "{n} मिनट पहले",
  "set.hAgo": "{n} घंटे पहले",
  "set.dAgo": "{n} दिन पहले",
  "set.tapConfirm": "पुष्टि के लिए टैप करें",
  "set.logout": "लॉग आउट",
  "set.regenId": "नई रैंडम पहचान बनाएँ",
  "set.linkedHere": "यह डिवाइस लिंक है",
  "set.linkedHereSub": "QR स्कैन से साइन इन किया गया। लॉग आउट करने पर चैट तक पहुँच हट जाएगी।",
  "set.confirmBtn": "पुष्टि करें",

  // account tab — shared device, blocked, erase, delete
  "set.sharedTitle": "साझा डिवाइस — बंद करने पर भूल जाएँ",
  "set.sharedSub":
    "टैब बंद होने पर इस ब्राउज़र की पहचान कुंजी मिट जाती है। सार्वजनिक या साझा कंप्यूटर पर चालू करें।",
  "set.blockedTitle": "🚫 ब्लॉक किए लोग ({n})",
  "set.blockedSub":
    "उनके मैसेज हर जगह छिपे रहते हैं और वे आप तक नहीं पहुँच सकते। सिर्फ़ इस डिवाइस पर।",
  "set.unblock": "अनब्लॉक करें",
  "set.eraseIdentity": "इस डिवाइस से पहचान मिटाएँ",
  "set.delAcct": "अकाउंट हटाएँ",
  "set.delAcctSub1": "इस डिवाइस से यह पहचान मिटाता है ",
  "set.delAcctSub2": "और सर्वर से",
  "set.delAcctSub3":
    ": आपके अपने रूम, मैसेज, सदस्यताएँ और गुप्त कुंजी हमेशा के लिए हट जाएँगे। आपकी पुरानी बैकअप कुंजी काम करना बंद कर देगी। इसे पूर्ववत नहीं किया जा सकता।",
  "set.delBusy": "अकाउंट हट रहा है…",
  "set.delTapAgain": "हमेशा के लिए हटाने के लिए फिर टैप करें",

  // account tab — app lock
  "set.lockTitle": "🔒 ऐप लॉक",
  "set.lockSub":
    "हर बार ऐप खोलने पर पासकोड माँगता है। दूसरा ड्यूरस पासकोड असली चैट के बजाय एक बिलकुल नया खाली ऐप खोलता है — कोई डिवाइस छीन ले तो काम का। कभी भी अपनी स्थायी एक्सेस कुंजी से वापस पाएँ।",
  "set.lockPwPh": "पासकोड (4+ अक्षर)",
  "set.duressPh": "ड्यूरस पासकोड (अलग)",
  "set.turningOn": "चालू हो रहा है…",
  "set.turnOnLock": "ऐप लॉक चालू करें",
  "set.lockOnMsg": "🔒 चालू — अगली बार ऐप खोलने पर पासकोड डालेंगे।",
  "set.curPw": "मौजूदा पासकोड",
  "set.newPw": "नया पासकोड",
  "set.changePw": "पासकोड बदलें",
  "set.tapRemove": "हटाने के लिए फिर टैप करें",
  "set.removeLock": "लॉक हटाएँ",

  // storage tab
  "set.storSub": "यह डिवाइस ऐप के लिए क्या रखता है — और भरने पर जगह कैसे खाली करें।",
  "set.storInUse": "इस्तेमाल में ऐप स्टोरेज",
  "set.storOf": "{used} / ~{total}",
  "set.storCap":
    "ब्राउज़र ऐप की उपयोग सीमा तय करता है। भर जाने पर ड्राफ़्ट और शेड्यूल मैसेज चुपचाप सेव होना बंद कर सकते हैं।",
  "set.storNoMeasure": "यह ब्राउज़र ऐप स्टोरेज नाप नहीं सकता।",
  "set.clearCacheTitle": "कैश फ़ाइलें साफ़ करें",
  "set.clearCacheSub":
    "डाउनलोड किए मीडिया और कैश लिंक प्रीव्यू हटाता है। आपके मैसेज, भेजी फ़ोटो, ड्राफ़्ट और सेटिंग कभी नहीं छूते — मीडिया अगली बार खोलने पर फिर डाउनलोड होता है।",
  "set.clearCacheBtn": "कैश साफ़ करें",
  "set.cacheDone": "हो गया — जगह खाली हुई।",
  "set.mediaMgr": "बड़ी फ़ाइलें: मीडिया मैनेजर",
  "set.mediaMgrSub":
    "कोई चैट खोलें → ऊपर गैलरी आइकन → “Space Media & Storage Manager” — चैट-दर-चैट फ़ोटो और फ़ाइलें देखें।",

  // tips tab
  "set.tipsSub": "ऐप जो सब जेस्चर और कुंजियाँ जानता है — कुछ आज़माएँ।",
  "set.tipS1": "मैसेज बॉक्स में",
  "set.tipS2": "किसी मैसेज पर",
  "set.tipS3": "चैट लिस्ट में",
  "set.t1k": "टाइप करें /",
  "set.t1v": "क्विक रिप्लाई दिखेंगे — चुनकर डाल दें",
  "set.t2k": "टाइप करें /roll",
  "set.t2v": "🎲 पासा, 🪙 सिक्का और /pick — आज़माएँ",
  "set.t3k": "टाइप करें @",
  "set.t3v": "नाम से किसी को ज़िक्र करें",
  "set.t4k": "टाइप करें @everyone",
  "set.t4v": "पूरे ग्रुप को एक साथ पिंग करें",
  "set.t5k": "↑ दबाएँ",
  "set.t5v": "अपना आख़िरी मैसेज संपादित करें",
  "set.t6k": "Ctrl / ⌘ + K",
  "set.t6v": "चैट और मैसेज खोजें",
  "set.t7k": "Esc",
  "set.t7v": "मेनू, खोज और पॉपअप बंद करें",
  "set.t8k": "इमेज पेस्ट करें",
  "set.t8v": "सीधे चैट में चली जाती है",
  "set.t9k": "फ़ाइलें विंडो पर छोड़ें",
  "set.t9v": "तुरंत अटैच हो जाती हैं",
  "set.t10k": "🎤 कैप्शन",
  "set.t10v": "बोलकर लिखें (वॉइस टाइपिंग)",
  "set.t11k": "घड़ी",
  "set.t11v": "एक बार शेड्यूल करें — या 🔁 रोज़ दोहराएँ",
  "set.t12k": "✏️ डूडल",
  "set.t12v": "बनाकर तस्वीर भेजें",
  "set.t13k": "🖊️ साथ में ड्रॉ",
  "set.t13v": "लाइव ड्रॉ — हर स्ट्रोक दिखता है",
  "set.t14k": "🎮 गेम खेलें",
  "set.t14v": "चैट में सीधे टिक-टैक-टो",
  "set.t15k": "🎬 साथ में देखें",
  "set.t15v": "YouTube वीडियो साथ-साथ देखें",
  "set.t16k": "🎨 ड्रॉ और अनुमान",
  "set.t16v": "एक बनाता है, एक पहचानता है — लाइव",
  "set.t17k": "फ़ोटो संपादित करें",
  "set.t17v": "भेजने से पहले फ़ोटो पर बनाएँ",
  "set.t18k": "कॉन्टैक्ट साझा करें",
  "set.t18v": "दोस्त का कार्ड भेजें ताकि दूसरे जोड़ सकें",
  "set.t19k": "📍 लाइव लोकेशन साझा करें",
  "set.t19v": "आपकी पिन रुकने तक चलती रहती है",
  "set.t20k": "पोल → 🎯 क्विज़",
  "set.t20v": "सही जवाब को चिह्नित करें",
  "set.t21k": "दाएँ स्वाइप",
  "set.t21v": "जवाब दें",
  "set.t22k": "बाएँ स्वाइप",
  "set.t22v": "चुनें",
  "set.t23k": "डबल-टैप",
  "set.t23v": "❤️ से रिएक्ट करें",
  "set.t24k": "फ़ुल-स्क्रीन फ़ोटो",
  "set.t24v": "ज़ूम के लिए डबल-टैप, खिसकाने के लिए खींचें",
  "set.t25k": "राइट-क्लिक",
  "set.t25v": "कॉपी, जवाब, चयन, इन्फ़ो…",
  "set.t26k": "दबाकर रखें",
  "set.t26v": "टच स्क्रीन पर वही मेनू",
  "set.t27k": "इमोजी को दबाकर रखें",
  "set.t27v": "स्किन टोन चुनें",
  "set.t28k": "याद दिलाएँ",
  "set.t28v": "उस पर कूदने वाला ⏰ अलार्म लगाएँ",
  "set.t29k": "मैसेज पर होवर",
  "set.t29v": "क्विक ❤️ रिएक्शन बार दिखता है",
  "set.t30k": "लंबा मैसेज",
  "set.t30v": "और दिखाएँ ⌄ से फैलाएँ",
  "set.t31k": "चैट स्वाइप करें",
  "set.t31v": "आर्काइव या हटाएँ",
  "set.t32k": "राइट-क्लिक / दबाकर रखें",
  "set.t32v": "पिन, म्यूट या हटाएँ",
  "set.t33k": "📝 खुद के लिए नोट",
  "set.t33v": "आपकी निजी चैट — लिंक, सूचियाँ, रिमाइंडर",
  "set.t34k": "वॉल्यूम 🔊",
  "set.t34v": "इस चैट के लिए अलग साउंड",
  "set.t35k": "पैलेट 🎨",
  "set.t35v": "अपना बबल रंग",
  "set.t36k": "पिन बार",
  "set.t36v": "पिन मैसेज पर टैप करके वहाँ जाएँ",
  "set.t37k": "Alt + ↑ / Alt + ↓",
  "set.t37v": "माउस के बिना चैट बदलें",
  "set.t38k": "आपकी प्रोफ़ाइल फ़ोटो",
  "set.t38v": "सेटिंग्स → अकाउंट — आपकी फ़ोटो दोस्तों तक पहुँचती है",
  "set.t39k": "🤝 किसी से मिलें",
  "set.t39v": "किसी विषय पर अजनबी ढूँढें — कॉन्टैक्ट नहीं चाहिए",
  "set.t40k": "📭 दूर संदेश",
  "set.t40v": "सेटिंग्स → ऑडियो — व्यस्त होने पर ऐप जवाब देता है",
};

/* -------------------------------- Tamil -------------------------------- */

const TA: Dict = {
  "common.offline":
    "ஆஃப்லைன் — சேமித்த அரட்டைகள் காட்டப்படுகின்றன. செய்திகள் வரிசையில் காத்திருக்கும்.",
  "common.settings": "அமைப்புகள்",
  "common.search": "தேடு",
  "common.use": "பயன்படுத்து",
  "common.or": "அல்லது",
  "common.join": "இணை",
  "common.new": "புதியது",
  "common.openingSettings": "அமைப்புகள் திறக்கிறது…",

  "side.tagline": "கோடுகள் மட்டும். தொலைபேசி இல்லை, மின்னஞ்சல் இல்லை.",
  "side.searchChats": "அனைத்து அரட்டைகளையும் தேடு",
  "side.newBroadcast": "புதிய ஒளிபரப்பு",
  "side.markAllRead": "அனைத்து அரட்டைகளையும் படித்ததாகக் குறி",
  "side.themeAccent": "தீம் & வண்ணம்",
  "side.yourName": "உங்கள் பெயர்",
  "side.namePh": "ஸ்பேஸ்களில் காட்டப்படும் பெயர்",
  "side.yourId": "உங்கள் ID",
  "side.copyId": "என் ID-ஐ நகலெடு",
  "side.restore": "ஏற்கனவே உள்ள ID-ஐ மீட்டெடு",
  "side.restorePh": "அணுகு விசை அல்லது ID (XXXXX-… / MAMA-…)",
  "side.backupToken": "காப்பு டோக்கன் (விருப்பம்)",
  "side.showQr": "QR கோட்டைக் காட்டு — தொலைபேசியால் ஸ்கேன் செய்",
  "side.createSpace": "ஸ்பேஸ் உருவாக்கு",
  "side.quick": "⚡ விரைவு",
  "side.quickSub": "8-இலக்கம்",
  "side.private": "🔒 தனிப்பட்ட",
  "side.privateSub": "பாதுகாப்பு",
  "side.joinExisting": "ஏற்கனவே உள்ள ஸ்பேஸில் இணை",
  "side.meetSomeone": "யாரையாவது சந்திப்போம்",
  "side.noChats": "இன்னும் அரட்டைகள் இல்லை",
  "side.noChatsMatch": "பொருந்தும் அரட்டைகள் இல்லை",
  "side.archived": "காப்பகம்",
  "side.myRooms": "என் அறைகள்",

  "form.spaceName": "ஸ்பேஸ் பெயர் (விருப்பம்)",
  "form.roomPw": "அறை கடவுச்சொல் (விருப்பம், 4+ எழுத்துகள்)",
  "form.joinCode": "8-இலக்கம் அல்லது XXXX-XXXX-XXXX",
  "form.roomPwIf": "அறை கடவுச்சொல் (பாதுகாப்பாக இருந்தால்)",

  "welcome.title": "எந்த ஸ்பேஸும் தேர்வு செய்யப்படவில்லை",
  "welcome.body":
    "ஸ்பேஸ் உருவாக்கி சீரான ஸ்பேஸ் எண் பெறுங்கள், அல்லது நண்பரின் எண்ணை உள்ளிட்டு அவரது அறையில் உடனே இணையுங்கள்.",
  "welcome.pick": "தொடங்க ஒரு அரட்டையைத் தேர்வு செய்யுங்கள்",
  "welcome.kSearch": "தேட Ctrl + K",
  "welcome.openMenu": "ஸ்பேஸ் பட்டியலைத் திற",

  "mob.start": "உரையாடலைத் தொடங்கு",
  "mob.identity": "உங்கள் தனிப்பட்ட அடையாளம்",
  "mob.privateId": "உங்கள் தனிப்பட்ட ID",
  "mob.noteSelf": "சுய குறிப்பு",
  "mob.enterName": "உங்கள் பெயரை உள்ளிடு",
  "mob.appearance": "தோற்றம் & விருப்பங்கள்",
  "mob.spaces": "ஸ்பேஸ்கள்",
  "mob.people": "மக்கள்",
  "mob.profile": "சுயவிவரம்",
  "mob.joinCodePh": "XXXX-XXXX-XXXX",

  "chat.message": "செய்தி...",
  "chat.editMsg": "செய்தியைத் திருத்து...",
  "chat.readonly": "படிக்க மட்டும் — ஹோஸ்ட் மட்டுமே இடம்போட முடியும்",
  "chat.slowMode": "மெதுவான பயன்முறை — {n}s காத்திருங்கள்",
  "chat.replying": "{name} க்கு பதில் அளிக்கிறீர்கள்...",
  "chat.offline":
    "நீங்கள் ஆஃப்லைனில் உள்ளீர்கள் — சேமித்த அரட்டைகள் காட்டப்படுகின்றன. இணைப்பு வந்ததும் உரை அனுப்பப்படும்.",
  "chat.voiceType": "குரல் தட்டச்சு — பேசி எழுது",
  "chat.voiceStop": "குரல் தட்டச்சை நிறுத்து",
  "f.all": "அனைத்தும்",
  "f.photos": "புகைப்படங்கள்",
  "f.videos": "காணொளிகள்",
  "f.links": "இணைப்புகள்",
  "f.docs": "ஆவணங்கள்",

  "set.theme": "தீம் & வண்ணங்கள்",
  "set.density": "லேஅவுட்",
  "set.audio": "ஒலி & விளைவுகள்",
  "set.identity": "அடையாளம் & கோட்",
  "set.storage": "சேமிப்பு",
  "set.tips": "குறிப்புகள் & குறுக்குவழிகள்",
  "set.language": "மொழி",
  "set.langTitle": "செயலியின் மொழி",
  "set.langDesc": "பொத்தான்கள், பட்டியல்கள் மற்றும் திரைகளுக்கான மொழியைத் தேர்ந்தெடுங்கள்.",
  "set.langNote":
    "நீங்கள் பெறும் செய்திகள் தானாக மொழிபெயர்க்கப்படாது — எந்தச் செய்தியிலும் Translate ஐப் பயன்படுத்துங்கள்.",

  "nudge.title": "உங்கள் ரகசிய விசையைச் சேமியுங்கள்",
  "nudge.body":
    "இந்தச் சாதனம் தொலைந்தால், இந்த விசை உங்கள் கணக்கை மீட்டெடுக்க ஒரே வழி. அமைப்புகள் → அடையாளம் & கோட் இலிருந்து நகலெடுங்கள்.",
  "nudge.open": "அமைப்புகளைத் திற",
  "nudge.later": "பிறகு",

  "set.header": "இடைவினை அமைப்புகள்",
  "set.headerSub": "தீம், லேஅவுட், ஒலி மற்றும் மொபைல் கட்டுப்பாடுகளைத் தனிப்பயனாக்கு",
  "f.unread": "படிக்காதது",
  "side.meetSub": "ஒரு தலைப்பில் அந்நியருடன் பேசுங்கள்",
  "mob.yourSpaces": "உங்கள் ஸ்பேஸ்கள்",
  "mob.yourProfile": "உங்கள் சுயவிவரம்",

  "common.noteSelf": "சுய குறிப்பு",
  "common.noteSelfSub": "உங்கள் தனிப்பட்ட அரட்டை — இணைப்புகள், பட்டியல்கள், நினைவூட்டல்கள்",
  "common.clear": "அழி",
  "chat.searchSpace": "இந்த ஸ்பேஸில் தேடு...",
  "side.emptyBody": "ஒரு ஸ்பேஸ் உருவாக்குங்கள், அல்லது ஸ்பேஸ் எண்ணுடன் இணையுங்கள்.",
  "side.noMatchFilter": "இப்போது “{filter}” வடிகட்டியில் எதுவும் இல்லை.",
  "side.everyArchived": "எல்லாம் காப்பகப்படுத்தப்பட்டுள்ளது",
  "side.archivedHint": "மறைக்கப்பட்ட அரட்டைகளைத் திறக்க மேலே உள்ள “காப்பகம்” ஐ விரிவாக்குங்கள்.",
  "side.lockedChats": "பூட்டிய அரட்டைகள்",
  "side.unlock": "பூட்டிய அரட்டைகளைத் திற",
  "side.myRoomsSub": "பின் செய்தவை & சமீபத்தில் திறந்தவை",
  "side.allChats": "அனைத்து அரட்டைகள்",
  "side.chat": "அரட்டை",
  "side.chats": "அரட்டைகள்",

  "mob.setName": "உங்கள்காட்டும் பெயரை அமை",
  "mob.startSub": "தனிப்பட்ட ஸ்பேஸ் உருவாக்கு அல்லது கோட்டுடன் இணை.",
  "mob.createSpaceLabel": "ஸ்பேஸ் உருவாக்கு",
  "mob.joinSpaceLabel": "ஸ்பேஸில் இணை",
  "mob.quickFull": "⚡ விரைவு 8-இலக்கம்",
  "mob.privateFull": "🔒 தனிப்பட்ட பாதுகாப்பு",
  "mob.creating": "உருவாக்குகிறது…",
  "mob.create": "உருவாக்கு",
  "mob.joining": "இணைகிறது…",
  "mob.join": "இணை",
  "mob.recentSpaces": "சமீபத்திய ஸ்பேஸ்கள்",
  "mob.spaceOne": "1 ஸ்பேஸ்",
  "mob.spacesMany": "{n} ஸ்பேஸ்கள்",
  "mob.emptyNoMatch": "பொருந்தும் ஸ்பேஸ்கள் இல்லை",
  "mob.noFilterChats": "“{filter}” அரட்டைகள் இல்லை",
  "mob.emptySpaces": "உங்கள் ஸ்பேஸ்கள் இங்கே தோன்றும்",
  "mob.emptyTry": "வேறு பெயர் அல்லது கோட்டை முயற்சிக்கவும்.",
  "mob.emptyFilter": "மேலும் அரட்டைகளைக் காண வேறு வடிகட்டியைத் தேர்ந்தெடுங்கள்.",
  "mob.emptyCreate":
    "ஒரு ஸ்பேஸ் உருவாக்கி அதன் கோட்டைப் பகிருங்கள், அல்லது யாரிடமும் கோட்டுடன் இணையுங்கள்.",
  "mob.profileNote": "ஸ்பேஸ்களில் நீங்கள் தேர்ந்தெடுத்த காட்டும் பெயர் மட்டுமே காட்டப்படும்.",
  "mob.displayName": "காட்டும் பெயர்",
  "mob.save": "சேமி",
  "mob.idShare":
    "நண்பர்களுடன் பகிருங்கள். புதிய சாதனத்தில் மீட்டெடுக்க அமைப்புகளிலிருந்து உங்கள் ரகசிய விசை தேவை.",
  "mob.copyId": "ID-ஐ நகலெடு",
  "mob.appearanceSub": "தீம், ஒலி, தனியுரிமை மற்றும் பல",

  "ap.sent": "கோரிக்கை அனுப்பப்பட்டது — ஹோஸ்ட் உங்களை அனுமதிக்க வேண்டும்.",
  "ap.waiting": "அனுமதிக்காக காத்திருக்கிறது",
  "ap.declined": "கோரிக்கை நிராகரிக்கப்பட்டது",
  "ap.cancel": "ரத்து",
  "ap.dismiss": "நீக்கு",
  "ap.tapWaiting":
    "ஹோஸ்ட் இன்னும் உங்களை அனுமதிக்கவில்லை — அனுமதி கிடைத்ததும் நீங்கள் தானாக இணையுவீர்கள்.",
  "ap.joinedToast": "நீங்கள் அனுமதிக்கப்பட்டீர்கள் — {name} இல் இணைந்தீர்கள்! 🎉",
  "ap.gone": "அந்த ஸ்பேஸ் இப்போது இல்லை.",
  "ap.requestFailed": "கோரிக்கையை அனுப்ப முடியவில்லை — மீண்டும் முயற்சிக்கவும்.",

  /* ---------------- Settings body (every tab) ---------------- */

  // shared buttons
  "set.done": "முடிந்தது",
  "set.cancel": "ரத்து",
  "set.save": "சேமி",
  "set.removeBtn": "நீக்கு",
  "set.loading": "ஏற்றுகிறது…",
  "set.back": "பின்",

  // appearance tab
  "set.themeVibe": "தீம் தேர்ந்தெடு",
  "set.themeVibeSub": "டெஸ்க்டாப் மற்றும் மொபைலுக்கான இடைவினை தீம் பட்டியைத் தேர்ந்தெடுங்கள்.",
  "set.accentTitle": "ஏக்ஸென்ட் வண்ணங்கள்",
  "set.accentSub": "இடைவினை முதன்மை ஏக்ஸென்ட் வண்ணத்தைத் தேர்ந்தெடுங்கள்.",
  "theme.auto.label": "ஆட்டோ பகல் & இரவு",
  "theme.auto.desc": "காலை 7–மாலை 7 வெளிச்சம், இரவு இருண்டது — தானாவே மாறும்",
  "theme.dark.label": "மிட்நைட் டார்க்",
  "theme.dark.desc": "இரவுக்கான ஸ்லீக் ஆழ் இருண்ட மோட்",
  "theme.light.label": "ப்யூர் லைட்",
  "theme.light.desc": "சுத்தமான அதிக-மாறுபாடு பகல் காட்சி",
  "theme.cyberpunk.label": "சைபர்பங்க் நியான்",
  "theme.cyberpunk.desc": "அதிக-மாறுபாடு நியான் இளஞ்சிவப்பு & ஊதா வைப்",
  "theme.sunset.label": "சன்செட் கோல்ட்",
  "theme.sunset.desc": "சூடான அம்பர் & தங்க ஒளித் தீம்",
  "theme.ocean.label": "டீப் ஓஷன்",
  "theme.ocean.desc": "ஜீவமான நீர் நீல & டீல் ஒளிர்வு",
  "theme.auto.short": "ஆட்டோ",
  "theme.dark.short": "மிட்நைட்",
  "theme.light.short": "லைட்",
  "theme.cyberpunk.short": "சைபர்பங்க்",
  "theme.sunset.short": "சன்செட்",
  "theme.ocean.short": "ஓஷன்",
  "accent.cyan": "சயன்",
  "accent.emerald": "மரகதம்",
  "accent.violet": "ஊதா",
  "accent.gold": "தங்கம்",
  "accent.rose": "ரோஜா",
  "side.accentTip": "ஏக்ஸென்ட்: {name}",

  // layout tab
  "set.densityTitle": "இடைவினை காட்சி அடர்த்தி",
  "set.densitySub": "அனைத்து சாதனங்களிலும் இடைவெளி மற்றும் லேஅவுட் அளவைச் சரிசெய்யுங்கள்.",
  "set.comfortable": "வசதியான மோட்",
  "set.comfortableSub": "தாராளமான இடைவெளி, பெரிய மெசேஜ் பபிள்கள், நிம்மதியான காட்சி",
  "set.compact": "காம்பாக்ட் மோட்",
  "set.compactSub": "குறைந்த இடத்தில் அதிக தகவல், மெல்லிய மெசேஜ் பேடிங்",
  "set.textSize": "உரை அளவு",
  "set.textSizeSub": "சாட் உரை, மெனுக்கள், சைட்பார், கம்போசரை ஒன்றாக அளவிடும்.",
  "set.ts.sm": "சிறியது",
  "set.ts.md": "நடுத்தரம்",
  "set.ts.lg": "பெரியது",
  "set.ts.xl": "மிகப் பெரியது",
  "set.mobileExp": "மொபைல் அனுபவம்",
  "set.mobileBar": "மொபைல் கீழ் குவிக் பார்",
  "set.mobileBarSub": "மொபைல் திரைகளில் விரைவு வழிசெலுத்தல் பொத்தான்களைக் காட்டு",

  // audio tab
  "set.audioTitle": "ஒலி & ஆடியோ",
  "set.audioSub":
    "மெசேஜ் சைம்கள் மற்றும் இடைவினை சவுண்ட்போர்டு விளைவுகளை அமைக்கவும். அழைப்பு ஆடியோ உங்கள் சாதனக் கட்டுப்பாட்டில் இருக்கும்.",
  "set.sfx": "இடைவினை சவுண்ட்போர்டு விளைவுகள்",
  "set.sfxSub": "அனுப்பிய/பெற்ற செய்திகளுக்கு சைம்கள் மற்றும் சவுண்ட்போர்டு விளைவுகளை இயக்கு",
  "set.typingInd": "நேரடி தட்டச்சுக் குறிகாட்டிகள்",
  "set.typingIndSub": "உரை எழுதும்போது தட்டச்சு நிலையைக் காட்டு",
  "set.msgNotif": "மெசேஜ் அறிவிப்புகள்",
  "set.msgNotifSub":
    "HeyMamaEy பின்னணியில் இருக்கும்போது புதிய செய்திகள் வரும்போது சாதன அறிவிப்புகளைக் காட்டு. சாட் மெனுவில் ஒரு ஸ்பேஸை முடக்கினால் அது எல்லா இடத்திலும் அமைதியாகும் — செயலி மூடியிருந்தாலும்.",
  "set.quietHours": "🌙 அமைதி நேரங்கள்",
  "set.quietSub":
    "இந்த நேரத்தில் அனைத்து அறிவிப்புகளும் அமைதி — செயலி மூடியிருக்கும்போது புஷ்களும். இந்தச் சாதனத்தின் நேரம் பயன்படுத்தப்படும்.",
  "set.from": "இலிருந்து",
  "set.to": "வரை",
  "set.quietNow": "🔕 இப்போது அமைதி",
  "set.away": "📭 விலகிய செய்தி",
  "set.awaySub":
    "இது இயக்கத்தில் இருக்கும்போது, ஒவ்வொருவரின் முதல் புதிய செய்திக்கும் உங்களிடமிருந்து ஒரு தானியங்கிப் பதில் செல்லும் — சாட்டில் ஒரு சாதாரண மெசேஜ். செயலி எங்காவது ஒரு தாவலில் திறந்திருக்க வேண்டும்.",
  "set.awayPh": "3 மணி வரை வகுப்பில் இருக்கிறேன் — பிறகு பதிலளிக்கிறேன் 🙏",
  "set.away1h": "1 மணி நேரம்",
  "set.away6pm": "மாலை 6 வரை",
  "set.awayManual": "நான் அணைக்கும் வரை",
  "set.awayOnOff":
    "இயக்கத்தில் — நீங்கள் அணைக்கும் வரை பதிலளிக்கும். ஒவ்வொருவரும் உங்களிடமிருந்து ஒரு முறை கேட்பார்கள்.",
  "set.awayOnAt":
    "இயக்கத்தில் — {time} வரை பதிலளிக்கும். ஒவ்வொருவரும் உங்களிடமிருந்து ஒரு முறை கேட்பார்கள்.",
  "set.awayExpired": "காலாவதியானது — புதிய அமர்வுக்கு மீண்டும் இயக்குங்கள்.",
  "set.awayOff": "அணைக்கப்பட்டுள்ளது. வேலைக்குக் கிளம்பும் முன் இயக்கிவிடுங்கள்.",

  // account tab — profile photo & display name
  "set.photoTitle": "உங்கள் ப்ரொபைல் புகைப்படம்",
  "set.photoSub":
    "நண்பர்கள் இதைத் தங்கள் சாட் பட்டியில் பார்ப்பார்கள். இது உங்கள் கணக்குடையது, எனவே நீங்கள் இணைக்கும் ஒவ்வொரு சாதனத்திலும் உடன் வரும்.",
  "set.photoSaving": "சேமிக்கிறது…",
  "set.photoChange": "புகைப்படம் மாற்று",
  "set.photoChoose": "புகைப்படம் தேர்வுசெய்",
  "set.nameTitle": "உங்கள் கும்பல் காட்டும் பெயர்",
  "set.nameSub": "பகிரப்பட்ட ஸ்பேஸ்களில் மற்ற பயனர்களுக்குத் தெரியும்.",
  "set.namePh": "காட்டும் பெயரை உள்ளிடு...",

  // account tab — privacy toggles
  "set.readReceipts": "படித்த ரசீதுகளை அனுப்பு",
  "set.readReceiptsSub":
    "நீங்கள் அவர்களின் செய்திகளைப் படித்ததை மற்றவர்கள் பார்க்க முடியும் (மெசேஜ் இன்ஃபோ). அதை அணைத்தால் “அனுப்பப்பட்டது” மட்டுமே தெரியும் — உங்கள் சாட் பேஜ் வழக்கம் போலவே தெளிவாகும்.",
  "set.dataSaver": "டேடா சேவர்",
  "set.dataSaverSub":
    "சாட் புகைப்படங்கள் தானாவே டவுன்லோடாகாமல் “தட்டி ஏற்று” பெட்டியைக் காட்டும் — மெதுவான அல்லது வரம்புள்ள நெட்வொர்க்குகளுக்கு ஏற்றது. வீடியோக்கள் பிளே அழுத்தினால் மட்டுமே ஏற்றப்படும்.",
  "set.linkPrev": "லிங்க் முன்னோட்டங்கள்",
  "set.linkPrevSub":
    "இயக்கத்தில் இருந்தால் லிங்கில் தலைப்பு, விவரம், சிறுபடம் தெரியும் (ஒவ்வொரு லிங்கும் ஒருமுறை ஏற்றப்படும்). அணைத்தால் லிங்க்கள் சாதாரண உரையாக இருக்கும், எதுவும் ஏற்றப்படாது.",

  // account tab — identity code & permanent key
  "set.idCode": "கும்பல் அடையாளக் கோட்",
  "set.idCodeSub": "உங்களது தனிப்பட்ட உள்ளூர் கிரிப்டோகிராஃபி அடையாளம்.",
  "set.copyCode": "கோட்டை நகலெடு",
  "set.keyTitle": "நிலையான ரகசிய அணுகு விசை",
  "set.keySub":
    "உங்கள் நிலையான ரகசிய அணுகு எண். எந்த சாதனத்திலும் உங்கள் கணக்கு & தரவைத் திறக்க இந்த எண்ணைப் பயன்படுத்துங்கள்.",
  "set.hideKey": "விசையை மறை",
  "set.revealKey": "விசையைக் காட்டு",
  "set.keyHidden": "நிலையான ரகசிய விசை மறைக்கப்பட்டுள்ளது",
  "set.setRevealPw": "காட்டும் கடவுக்குறியை அமை",
  "set.enterPw": "உங்கள் கடவுக்குறியை உள்ளிடு",
  "set.pwProtects": "இந்தக் கடவுக்குறி இந்தச் சாதனத்தில் உங்கள் விசையைப் பாதுகாக்கிறது.",
  "set.keyNeverShare": "உங்கள் ரகசிய அணுகு விசையை யாருடனும் பகிர வேண்டாம்.",
  "set.revealPermanent": "நிலையான விசையைக் காட்டு",
  "set.newPwPh": "புதிய கடவுக்குறி (4+ எழுத்துகள்)",
  "set.repeatPwPh": "கடவுக்குறியை மீண்டும் உள்ளிடு",
  "set.pwPh": "கடவுக்குறி",
  "set.setting": "அமைக்கிறது…",
  "set.setPw": "கடவுக்குறியை அமை",
  "set.checking": "சரிபார்க்கிறது…",
  "set.unlockKey": "விசையைத் திற",
  "set.forgotPw": "கடவுக்குறி மறந்துவிட்டதா?",
  "set.pwNoMatch": "கடவுக்குறிகள் பொருந்தவில்லை.",
  "set.pwEnter": "உங்கள் கடவுக்குறியை உள்ளிடு.",
  "set.pwWrong": "தவறான கடவுக்குறி.",
  "set.yourPermNumber": "உங்கள் நிலையான அணுகு எண்",
  "set.copyPermKey": "நிலையான விசையை நகலெடு",
  "set.copyBackup": "முழு காப்புப்பிரதியையும் நகலெடு",

  // account tab — restore on another device
  "set.restoreTitle": "மற்ற சாதனத்தில் கணக்கைத் திற",
  "set.restoreSub":
    "இந்தச் சாதனத்தில் அடையாளம் & தரவை மாற்றவோ மீட்டெடுக்கவோ உங்கள் நிலையான அணுகு விசையை உள்ளிடுங்கள்.",
  "set.enterKey": "விசையை உள்ளிடு",
  "set.restoreLabel1": "1 — நிலையான அணுகு விசை (எ.கா. A1B2C-D3E4F-5G6H7-J8K9M):",
  "set.restorePh1": "XXXXX-XXXXX-XXXXX-XXXXX (அல்லது பழைய 8492-3841-9021)",
  "set.restoreLabel2": "2 — குறியாக்கப்பட்ட காப்பு டோக்கன்",
  "set.optional": "(விருப்பம்)",
  "set.restorePh2": "HEYMAMA_KEY2_… (அல்லது பழைய HEYMAMA_KEY_…)",
  "set.restoreHint":
    "குறியாக்கப்பட்ட காப்புகள் (HEYMAMA_KEY2_) பொருந்தும் அணுகு விசையால் மட்டுமே திறக்கும் — மேலே விசையையும் இங்கே டோக்கனையும் ஒட்டவும். பழைய HEYMAMA_KEY_ டோக்கன் தன்னிறைவு கொண்டது, எந்தப் புலத்திலும் செல்லும்.",
  "set.syncing": "ஸ்பேஸ்கள் & சாட்கள் ஒத்திசைக்கப்படுகின்றன...",
  "set.accessLoad": "கணக்கைத் திறந்து தரவை ஏற்று",

  // account tab — QR link + linked devices
  "set.linkComputer": "கணினியை இணை",
  "set.linkComputerSub":
    "கணினியில் காட்டப்படும் QR கோட்டை ஸ்கேன் செய்து அங்கே உங்கள் சாட்களைத் திற.",
  "set.scanQr": "QR ஸ்கேன்",
  "set.scanQrHint":
    "நம்பகமான கோடுகளை மட்டுமே ஸ்கேன் செய்யுங்கள் — ஸ்கேன் செய்வது இந்தச் சாதனத்தின் கணக்கைக் கோட்டைக் காட்டும் திரையுடன் பகிரும்.",
  "set.linkPhone": "தொலைபேசியை இணை",
  "set.linkPhoneSub":
    "இங்கே QR கோட்டைக் காட்டு, பின் தொலைபேசியால் ஸ்கேன் செய்து இந்தத் திரையில் உங்கள் சாட்களைத் திற.",
  "set.showQrBtn": "QR காட்டு",
  "set.showQrHint":
    "கோடு 2 நிமிடம் மட்டுமே நீடிக்கும், அதில் ரகசியம் எதுவும் இல்லை — அனுப்பும் வேலை உங்கள் தொலைபேசி செய்யும்.",
  "set.linkedTitle": "இணைக்கப்பட்ட சாதனங்கள்",
  "set.linkedSub": "QR கோட்டால் இணைத்த கணினிகள். எப்போது வேண்டுமானாலும் வெளியேற்று.",
  "set.linkedEmpty":
    "இன்னும் இணைக்கப்பட்ட சாதனங்கள் இல்லை — கணினியில் செயலியைத் திற, “QR கோட்டைக் காட்டு” என்பதைத் தேர்ந்தெடு, பின் இங்கே ஸ்கேன் செய்.",
  "set.lastActive": "கடைசியாக {when}",
  "set.justNow": "இப்போதுதான்",
  "set.mAgo": "{n} நிமிடம் முன்",
  "set.hAgo": "{n} மணி நேரம் முன்",
  "set.dAgo": "{n} நாள் முன்",
  "set.tapConfirm": "உறுதிசெய்யத் தட்டு",
  "set.logout": "வெளியேறு",
  "set.regenId": "புதிய சீரான அடையாளம் உருவாக்கு",
  "set.linkedHere": "இந்தச் சாதனம் இணைக்கப்பட்டுள்ளது",
  "set.linkedHereSub": "QR ஸ்கேன் மூலம் உள்நுழைந்தது. வெளியேறினால் சாட்கள் அணுகல் நீக்கப்படும்.",
  "set.confirmBtn": "உறுதிசெய்",

  // account tab — shared device, blocked, erase, delete
  "set.sharedTitle": "பகிரப்பட்ட சாதனம் — மூடினால் மறந்துவிடு",
  "set.sharedSub":
    "தாவல் மூடப்படும்போது இந்த உலாவியின் அடையாள விசை அழிக்கப்படும். பொது அல்லது பகிரப்பட்ட கணினிகளில் இயக்கு.",
  "set.blockedTitle": "🚫 தடுக்கப்பட்டவர்கள் ({n})",
  "set.blockedSub":
    "அவர்களின் செய்திகள் எல்லா இடத்திலும் மறைக்கப்பட்டிருக்கும், அவர்களால் உங்களைத் தொடர்புகொள்ள முடியாது. இந்தச் சாதனத்தில் மட்டும்.",
  "set.unblock": "தடுப்பை நீக்கு",
  "set.eraseIdentity": "இந்தச் சாதனத்திலிருந்து அடையாளத்தை அழி",
  "set.delAcct": "கணக்கை நீக்கு",
  "set.delAcctSub1": "இந்தச் சாதனத்தில் இந்த அடையாளத்தை அழிக்கிறது ",
  "set.delAcctSub2": "மற்றும் சேவையகத்தில்",
  "set.delAcctSub3":
    ": நீங்கள் வைத்துள்ள அறைகள், உங்கள் செய்திகள், உறுப்பினர்கள் மற்றும் ரகசிய விசை என்றென்றும் நீக்கப்படும். உங்கள் பழைய காப்பு விசை வேலைசெய்யாது. இது செயல்தவிர்க்க முடியாது.",
  "set.delBusy": "கணக்கு நீக்கப்படுகிறது…",
  "set.delTapAgain": "என்றென்றும் நீக்க மீண்டும் தட்டு",

  // account tab — app lock
  "set.lockTitle": "🔒 செயலி பூட்டு",
  "set.lockSub":
    "இந்தச் சாதனத்தில் செயலி ஒவ்வொரு முறை திறக்கும்போதும் கடவுக்குறி கேட்கிறது. இரண்டாவது அழுத்தக் கடவுக்குறி உண்மையான சாட்களுக்குப் பதிலாக புதிய வெற்றுச் செயலியைத் திறக்கும் — யாராவது சாதனத்தைப் பிடித்தால் பயனுள்ளது. எப்போது வேண்டுமானாலும் உங்கள் நிலையான அணுகு விசையால் மீட்டெடுக்கலாம்.",
  "set.lockPwPh": "கடவுக்குறி (4+ எழுத்துகள்)",
  "set.duressPh": "அழுத்தக் கடவுக்குறி (வேறுபட்டது)",
  "set.turningOn": "இயங்குகிறது…",
  "set.turnOnLock": "செயலி பூட்டை இயக்கு",
  "set.lockOnMsg": "🔒 இயக்கத்தில் — அடுத்த முறை செயலி திறக்கும்போது கடவுக்குறி உள்ளிடுவீர்கள்.",
  "set.curPw": "நடப்பு கடவுக்குறி",
  "set.newPw": "புதிய கடவுக்குறி",
  "set.changePw": "கடவுக்குறியை மாற்று",
  "set.tapRemove": "நீக்க மீண்டும் தட்டு",
  "set.removeLock": "பூட்டை நீக்கு",

  // storage tab
  "set.storSub":
    "இந்தச் சாதனம் செயலிக்காக என்ன வைத்திருக்கிறது — நிரம்பும்போது இடத்தை எப்படி காலிசெய்வது.",
  "set.storInUse": "பயன்பாட்டில் உள்ள செயலி சேமிப்பு",
  "set.storOf": "{used} / ~{total}",
  "set.storCap":
    "உலாவி ஒரு செயலி எவ்வளவு பயன்படுத்தலாம் என்ற வரம்பை விதிக்கிறது. நிரம்பினால் வரைவுகளும் திட்டமிட்ட செய்திகளும் சத்தமில்லாமல் சேமிப்பதை நிறுத்தலாம்.",
  "set.storNoMeasure": "இந்த உலாவியால் செயலி சேமிப்பை அளக்க முடியாது.",
  "set.clearCacheTitle": "கேச் கோப்புகளை அழி",
  "set.clearCacheSub":
    "டவுன்லோடு செய்த மீடியா மற்றும் கேச் லிங்க் முன்னோட்டங்களை நீக்குகிறது. உங்கள் செய்திகள், அனுப்பிய புகைப்படங்கள், வரைவுகள், அமைப்புகள் ஒருபோதும் தொடப்படாது — அடுத்த முறை திறக்கும்போது மீடியா மீண்டும் டவுன்லோடாகும்.",
  "set.clearCacheBtn": "கேச்சை அழி",
  "set.cacheDone": "முடிந்தது — இடம் காலியானது.",
  "set.mediaMgr": "பெரிய கோப்புகள்: மீடியா மேலாளர்",
  "set.mediaMgrSub":
    "ஒரு சாட்டைத் திற → மேலே கேலரி ஐகான் → “Space Media & Storage Manager” — சாட் வாரியாக புகைப்படங்கள், கோப்புகளை மதிப்பாய்வுசெய்.",

  // tips tab
  "set.tipsSub": "செயலி அறிந்த ஒவ்வொரு சைகையும் குறியீடும் — சிலவற்றை முயற்சியுங்கள்.",
  "set.tipS1": "மெசேஜ் பெட்டியில்",
  "set.tipS2": "ஒரு செய்தியில்",
  "set.tipS3": "சாட் பட்டியில்",
  "set.t1k": "டைப் /",
  "set.t1v": "விரைவுப் பதில்கள் தோன்றும் — ஒன்றைத் தேர்ந்தெடுத்துப் போடு",
  "set.t2k": "டைப் /roll",
  "set.t2v": "🎲 டைஸ், 🪙 நாணயம் மற்றும் /pick — முயற்சியுங்கள்",
  "set.t3k": "டைப் @",
  "set.t3v": "பெயரால் யாரையாவது குறிப்பிடு",
  "set.t4k": "டைப் @everyone",
  "set.t4v": "முழுக் குழுவையும் ஒரே முறை பிங் செய்",
  "set.t5k": "↑ அழுத்து",
  "set.t5v": "உங்கள் கடைசி செய்தியைத் திருத்து",
  "set.t6k": "Ctrl / ⌘ + K",
  "set.t6v": "சாட்களையும் செய்திகளையும் தேடு",
  "set.t7k": "Esc",
  "set.t7v": "மெனுக்கள், தேடல், பாப்அப்களை மூடு",
  "set.t8k": "படத்தை ஒட்டு",
  "set.t8v": "நேரடியாக சாட்டுக்குச் செல்லும்",
  "set.t9k": "கோப்புகளை விண்டோவில் விடு",
  "set.t9v": "உடனே இணைக்கப்படும்",
  "set.t10k": "🎤 விளக்கக்குறிப்புகள்",
  "set.t10v": "பேசி எழுது (குரல் தட்டச்சு)",
  "set.t11k": "கடிகாரம்",
  "set.t11v": "ஒருமுறை திட்டமிடு — அல்லது 🔁 தினமும் மீண்டும் செய்",
  "set.t12k": "✏️ டூடில்",
  "set.t12v": "வரைந்து படத்தை அனுப்பு",
  "set.t13k": "🖊️ சேர்ந்து வரை",
  "set.t13v": "நேரலையில் வரை — ஒவ்வொரு வரியும் தெரியும்",
  "set.t14k": "🎮 விளையாடு",
  "set.t14v": "சாட்டிலேயே டிக்-டாக்-டோ",
  "set.t15k": "🎬 சேர்ந்து பார்",
  "set.t15v": "YouTube வீடியோவை ஒத்திசைவாகப் பார்",
  "set.t16k": "🎨 வரை & யூகி",
  "set.t16v": "ஒருவர் வரைகிறார், ஒருவர் யூகிக்கிறார் — நேரலை",
  "set.t17k": "புகைப்படம் திருத்து",
  "set.t17v": "அனுப்பும் முன் புகைப்படத்தில் வரை",
  "set.t18k": "தொடர்பைப் பகிர்",
  "set.t18v": "நண்பரின் அட்டையை அனுப்பு, மற்றவர்கள் சேர்க்கட்டும்",
  "set.t19k": "📍 நேரடி இடத்தைப் பகிர்",
  "set.t19v": "நீங்கள் நிறுத்தும் வரை உங்கள் பின் நகர்ந்துகொண்டே இருக்கும்",
  "set.t20k": "வாக்கெடுப்பு → 🎯 வினாடிவினா",
  "set.t20v": "சரியான விடையைக் குறியிடு",
  "set.t21k": "வலது ஸ்வைப்",
  "set.t21v": "பதிலளி",
  "set.t22k": "இடது ஸ்வைப்",
  "set.t22v": "தேர்ந்தெடு",
  "set.t23k": "இரட்டைத் தட்டு",
  "set.t23v": "❤️ உடன் வினைபுரி",
  "set.t24k": "முழுத்திரைப் புகைப்படம்",
  "set.t24v": "பெரிதாக்க இரட்டைத் தட்டு, நகர்த்தியை இழு",
  "set.t25k": "வலது கிளிக்",
  "set.t25v": "நகல், பதில், தேர்வு, இன்ஃபோ…",
  "set.t26k": "அழுத்திப் பிடி",
  "set.t26v": "தொடுதிரைகளில் அதே மெனு",
  "set.t27k": "இமோஜியை நீண்டநேரம் அழுத்து",
  "set.t27v": "சரும நிறத்தைத் தேர்ந்தெடு",
  "set.t28k": "நினைவூட்டு",
  "set.t28v": "அதற்குக் குதிக்கும் ⏰ அலாரம் அமை",
  "set.t29k": "செய்தியில் மேல்மூடு",
  "set.t29v": "விரைவு ❤️ வினைப்பட்டி தோன்றும்",
  "set.t30k": "நீளமான செய்தி",
  "set.t30v": "மேலும் ⌄ விரிவாக்கும்",
  "set.t31k": "சாட்டை ஸ்வைப் செய்",
  "set.t31v": "காப்பகம் அல்லது நீக்கு",
  "set.t32k": "வலது கிளிக் / பிடி",
  "set.t32v": "பின், முடக்கு, அல்லது நீக்கு",
  "set.t33k": "📝 சுயக் குறிப்பு",
  "set.t33v": "உங்கள் தனிப்பட்ட சாட் — லிங்க்கள், பட்டியல்கள், நினைவூட்டல்கள்",
  "set.t34k": "ஒலி 🔊",
  "set.t34v": "இந்தச் சாட்டுக்குத் தனிஒலி",
  "set.t35k": "பாலெட் 🎨",
  "set.t35v": "தனிப்பட்ட பபிள் நிறம்",
  "set.t36k": "பின் பார்",
  "set.t36v": "பின்செய்தியைத் தட்டி அங்கே செல்",
  "set.t37k": "Alt + ↑ / Alt + ↓",
  "set.t37v": "சுட்டியின்றி சாட்களை மாற்று",
  "set.t38k": "உங்கள் ப்ரொபைல் புகைப்படம்",
  "set.t38v": "அமைப்புகள் → கணக்கு — உங்களது நண்பர்களிடம் செல்லும்",
  "set.t39k": "🤝 யாரையாவது சந்தி",
  "set.t39v": "ஒரு தலைப்பில் அந்நியரைக் கண்டுபிடி — தொடர்புகள் தேவையில்லை",
  "set.t40k": "📭 விலகிய செய்தி",
  "set.t40v": "அமைப்புகள் → ஒலி — நீங்கள் பிஸியாக இருக்கும்போது செயலி பதிலளிக்கும்",
};

/* -------------------------------- store -------------------------------- */

const DICTS: Record<AppLang, Dict> = { en: EN, hi: HI, ta: TA };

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
  return DICTS[current][key] ?? EN[key] ?? key;
}
