// In-chat Word battle: one secret 5-letter word per day, everyone in the
// chat guesses against the SAME word, green/yellow/black tiles show how
// close each guess was, fewest tries wins.
//
// Same trick as polls and tic-tac-toe: the card is a marker message, and
// every guess is a separate HIDDEN message keyed by the card's id. The
// normal message sync carries the whole game — zero server changes, and
// state survives reloads, offline queues and multi-device exactly like
// poll votes do.

/** Hidden guess: `__word_guess__:<cardId>:<word>` (lowercase a-z). */
export const WORD_GUESS_PREFIX = "__word_guess__:";

/** Card header line: `🔤 **WORD BATTLE**` — readable in exports/search. */
const WORD_HEADER_RE = /^🔤\s*\*\*WORD BATTLE\*\*$/;

/** The word is always five letters; six tries, Wordle rules. */
export const WORD_LENGTH = 5;
export const MAX_TRIES = 6;

/**
 * Structural view of a message. Deliberately NOT imported from heymama:
 * heymama imports THIS module for the unread filter, and a cycle would be
 * nasty to untangle. `Message` satisfies it structurally.
 */
type WordMessage = {
  id: string;
  authorId: string;
  authorName?: string;
  text?: string;
  createdAt: number;
};

/* ---------- the built-in word list ---------- */

// ~600 common five-letter words: no internet needed, rotates daily for
// years. Kept as one whitespace-separated blob — one string is far more
// compact than 600 quoted literals.
const WORDS_RAW = `
about above abuse actor acute adapt admit adopt adult after again
agent agree ahead alarm album alert alien align alike alive allow
alone along alter amber amend among angel anger angle angry ankle
apart apple apply arena argue arise armor aroma array arrow aside
asset audio audit avoid awake award aware awful bacon badge badly
baker basic basis beach beard beast begin being below bench berry
birth black blade blame blast blaze bleak blend bless blind blink
bliss block bloom board boost bound brain brand brave bread break
breed brick bride brief bring brisk broad broke brook brush build
built bunch burst buyer cabin cable candy canoe cargo carry carve
catch cause cedar chain chair chalk champ chant chaos charm chart
chase cheap check cheek cheer chess chest chief child chill china
chips choir choke chord chunk churn cider cigar civil claim clamp
clash clasp class clean clear clerk click cliff climb cloak clock
clone close cloth cloud clown coach coast cocoa colon color comet
comic coral couch cough could count court cover crack craft crane
crazy cream creed creek creep crest crime crisp cross crowd crown
crude cruel crush crust curly curve cycle daily dairy dance dealt
death debut decay delay depth diary digit dirty ditch diver dodge
doubt dough dozen drain drama drank drawn dread dream dress dried
drift drill drink drive drone drool drove drown drunk dryer dusty
dwarf eager eagle early earth eaten ebony eight elbow elder elect
elite email empty enemy enjoy enter entry equal equip erase error
essay event every exact exile exist extra fable facet fairy faith
false fancy fatal fault favor feast fence ferry fever fiber field
fifth fifty fight final first fixed flame flash fleet flesh flick
fling float flock flood flour flown fluid flush focus foggy force
forge forth forty forum found frame fraud fresh fried front frost
fruit fully funny giant given glare glass gleam glide globe glory
glove going grace grade grain grand grant grape graph grasp grass
grave graze green greet grief grill grind groan groom grope group
grove growl grown guard guess guest guide guild guilt guise gummy
gusto gusty habit hairy happy harsh haste hatch haunt haven heart
heavy hedge hello hence herbs hoist hinge hobby honey honor horse
hotel house human humor hurry ideal image imply index inner input
irony issue ivory jelly jewel joint joker judge juice jumbo karma
kayak knack kneel knife knock knelt kudos kebab known label labor ladle
later laugh layer learn lease leave lemon leafy level lever light
lilac limit linen liner lived liver llama lobby local lodge lofty
logic loose lorry lower loyal lucky lunar lunch lying lyric magic
major maker mango maple marsh match mayor meant medal media mercy
merge messy metal meter midst might mimic miner minor minus mirth
mixed model money month moral motor mount mouse mouth movie mower
mucus muddy mural music myths naive naked nasty naval navel needy
nerve never newly night noble noise north notch novel nurse nylon
oasis occur ocean offer often olive onion orbit order organ other
otter ought ounce outer owner oxide ozone paint panel panic pansy
paper parka parse party pasta patch pause peace peach pearl pedal
penny perch peril petal phase phone photo piano piece pilot pinch
pious pixel pizza place plaid plain plane plank plant plate plaza
plead pluck plumb plume plump plush pivot point polar polka porch
pouch pound power prawn press price pride prime print prior prize
probe prone proof proud prove prowl prune psalm pulse punch pupil
purse queen query quest queue quick quiet quill quilt quirk quota
quote radar radio raise rally ranch range rapid ratio raven reach
react ready realm rebel refer reign relax relay renew repay reply
rerun rhyme rider ridge rifle right rigid rinse risen rival river
roast robin robot rocky rogue roman rough round route royal ruddy
ruler rumor rural sadly saint salad salon salsa salty sandy sauce
scale scalp scaly scamp scant scare scarf scene scent scoop scope
score scorn scout scrap scrub screw skimp sheen seize sense serve
seven sever shade shaft shake shall shame shape shard share shark
sharp shave sheep sheer sheet shelf shell shift shine shirt shock
shone shore short shout shove shown shred shrub shrug sight silky
silly since siren sixth sixty skate skill skirt skull slate sleek
sleep sleet slice slick slide slime slope small smart smash smear
smell smile smirk smoke snack snake sneak snowy sober solar solid
solve sonar sonic sorry sound south space spade spare spark speak
spell spend spice spike spill spine spite splat split spoil spoke
spoon sport spout spray sprig spurn squad squat stack staff stage
stain stair stake stale stalk stall stamp stand stare stark start
state steal steam steel steep steer stick stiff still sting stock
stole stone stony stood stool store stork storm story stout stove
strap straw stray strip stuck study stuff stump stung style sugar
suite sunny super surge swamp swarm swear sweat sweep sweet swept
swift swing swore sworn syrup table taken tally tango taper tardy
taste teach tempo tenth thank theft their theme there these thick
thief thigh thing think third thorn those three threw throw thumb
thump tidal tiger tight timer tired title toast today token tonic
tooth topaz topic torch total touch tough towel tower toxic trace
track trade trail train trait tramp trash treat trend trial tribe
trick tried troop trout truce truck truly trunk trust truth tulip
tumor tutor twist typed ultra uncle under union unity until upper
upset urban urged usage usual utter vague valet valid value valve
vapor vault venue verve video viral virus visit visor vital vivid
vocal voice voter vowel wagon waste watch water waver weary weave
wedge weigh weird whale wheat wheel where which while whirl whisk
white whole widen widow width windy witch woman world worry worse
worst worth would wound woven wrath wreck wrist write wrong wrote
yield young yours youth zebra
`;

/** The answer list — deterministic, offline, shared by every device. */
export const WORD_LIST: readonly string[] = WORDS_RAW.trim().split(/\s+/);

/* ---------- the daily word ---------- */

/** FNV-1a — tiny, fast, and identical on every device. */
function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** UTC day key of a card — everyone derives the SAME word from it. */
function dayKeyOf(card: WordMessage): string {
  return new Date(card.createdAt).toISOString().slice(0, 10);
}

/** The answer for a day: stable forever, same on every device. */
function dailyWord(dayKey: string): string {
  return WORD_LIST[hashString(dayKey) % WORD_LIST.length] ?? "charm";
}

/** "Mon, Dec 15" from the day key (UTC) — no timezone drift between devices. */
function formatDayLabel(dayKey: string): string {
  try {
    return new Date(`${dayKey}T00:00:00Z`).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return dayKey;
  }
}

/* ---------- scoring ---------- */

export type Tile = "correct" | "present" | "absent";

/** Wordle scoring: greens first, then yellows against what's left. */
export function scoreGuess(word: string, guess: string): Tile[] {
  const tiles: Tile[] = Array<Tile>(WORD_LENGTH).fill("absent");
  const left: Record<string, number> = {};
  for (let i = 0; i < WORD_LENGTH; i += 1) {
    const letter = word.charAt(i);
    if (guess.charAt(i) === letter) {
      tiles[i] = "correct";
    } else {
      left[letter] = (left[letter] ?? 0) + 1;
    }
  }
  for (let i = 0; i < WORD_LENGTH; i += 1) {
    if (tiles[i] === "correct") continue;
    const letter = guess.charAt(i);
    if ((left[letter] ?? 0) > 0) {
      tiles[i] = "present";
      left[letter] = (left[letter] ?? 0) - 1;
    }
  }
  return tiles;
}

/* ---------- card text / hidden controls ---------- */

/** The text of a fresh Word battle card. */
export function wordCardText(): string {
  return "🔤 **WORD BATTLE**";
}

/** Parses a Word battle card header, or null when the text isn't one. */
export function readWordBattle(text: string | null | undefined): { title: string } | null {
  if (!text || !WORD_HEADER_RE.test(text)) return null;
  return { title: "Word battle" };
}

/** True for the hidden guess messages that drive a battle. */
export function isWordControl(text: string | null | undefined): boolean {
  return Boolean(text?.startsWith(WORD_GUESS_PREFIX));
}

/** Body of a hidden guess message. */
export function guessMessageText(cardId: string, guess: string): string {
  return `${WORD_GUESS_PREFIX}${cardId}:${guess.trim().toLowerCase()}`;
}

/* ---------- derivation from the message list ---------- */

export type WordGuess = {
  word: string;
  tiles: Tile[];
  at: number;
  id: string;
};

export type WordPlayer = {
  id: string;
  name: string;
  /** Counted guesses in order — stops at the solve or at MAX_TRIES. */
  guesses: WordGuess[];
  solved: boolean;
  /** Tries used (1..MAX_TRIES) when solved. */
  tries: number | null;
  solvedAt: number | null;
  /** Burned every try without solving. */
  out: boolean;
};

export type WordBattleView = {
  /** The secret answer for this card's day. */
  word: string;
  /** e.g. "Mon, Dec 15". */
  dayLabel: string;
  /** Players (≥1 guess): solved first by fewest tries, then by progress. */
  players: WordPlayer[];
  /** Best solve, or null while nobody has cracked it. */
  champion: WordPlayer | null;
};

/**
 * Rebuilds a battle purely from the message list: every guess keyed by the
 * card's id, scored against the card's daily word. Order is server
 * timestamps with the message id as tiebreak, so devices agree even under
 * clock skew; malformed guesses are dropped identically everywhere.
 */
export function deriveWordBattle(card: WordMessage, all: readonly WordMessage[]): WordBattleView {
  const dayKey = dayKeyOf(card);
  const word = dailyWord(dayKey);
  const dayLabel = formatDayLabel(dayKey);

  const byAuthor = new Map<string, { name: string; guesses: WordGuess[] }>();
  for (const m of all) {
    if (m.id === card.id) continue;
    const text = m.text;
    if (!text?.startsWith(WORD_GUESS_PREFIX)) continue;
    const rest = text.slice(WORD_GUESS_PREFIX.length);
    const sep = rest.lastIndexOf(":");
    if (sep < 0 || rest.slice(0, sep) !== card.id) continue;
    const guess = rest.slice(sep + 1).toLowerCase();
    if (guess.length !== WORD_LENGTH || !/^[a-z]+$/.test(guess)) continue;
    let entry = byAuthor.get(m.authorId);
    if (!entry) {
      entry = { name: m.authorName || "Someone", guesses: [] };
      byAuthor.set(m.authorId, entry);
    }
    entry.guesses.push({ word: guess, tiles: scoreGuess(word, guess), at: m.createdAt, id: m.id });
  }

  const players: WordPlayer[] = [];
  for (const [id, entry] of byAuthor) {
    entry.guesses.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const solvedIndex = entry.guesses.findIndex((g) => g.word === word);
    const solved = solvedIndex >= 0;
    // Past the solve nothing counts; six misses and you're out.
    const stop = solved ? solvedIndex + 1 : Math.min(entry.guesses.length, MAX_TRIES);
    const guesses = entry.guesses.slice(0, stop);
    players.push({
      id,
      name: entry.name,
      guesses,
      solved,
      tries: solved ? guesses.length : null,
      solvedAt: solved ? (guesses[solvedIndex]?.at ?? null) : null,
      out: !solved && entry.guesses.length >= MAX_TRIES,
    });
  }

  players.sort((a, b) => {
    if (a.solved !== b.solved) return a.solved ? -1 : 1;
    if (a.solved && b.solved) {
      return (a.tries ?? 0) - (b.tries ?? 0) || (a.solvedAt ?? 0) - (b.solvedAt ?? 0);
    }
    return b.guesses.length - a.guesses.length;
  });

  return { word, dayLabel, players, champion: players.find((p) => p.solved) ?? null };
}
