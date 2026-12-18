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

export type AppLang = "en" | "hi" | "ta";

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
