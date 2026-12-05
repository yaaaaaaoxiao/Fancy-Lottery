import { L } from './i18n';

/**
 * How a prize moves from one winner to the next.
 * - full:  every winner gets the whole show.
 * - quick: the first winner gets the whole show, then Space flies straight to the next.
 * - auto:  like quick, but it keeps going by itself.
 */
export type Pace = 'full' | 'quick' | 'auto';

export interface Win {
  n: number;
  /** When it was drawn, as a Unix timestamp in milliseconds. */
  at: number;
}

export interface Prize {
  id: string;
  name: string;
  /** How many winners this prize has in total. */
  count: number;
  pace: Pace;
  /** Winners in the order they were drawn. */
  winners: Win[];
  /**
   * Numbers that were drawn for this prize and then cancelled, for example
   * because nobody claimed them. They stay out of every later draw until the
   * host puts them back.
   */
  cancelled: Win[];
}

export interface State {
  min: number;
  max: number;
  /** May one number win more than one prize? It can never win the same prize twice. */
  allowRepeats: boolean;
  showNumbers: boolean;
  showHistory: boolean;
  prizes: Prize[];
  /** The prize the next draw is for. */
  currentId: string | null;
}

const KEY = 'fancy-lottery/v2';
const OLD_KEY = 'fancy-lottery/v1';
export const MAX_WINNERS = 999;

/** The first built-in name not taken yet, in the language in use. */
export function suggestName(existing: Prize[]): string {
  for (const name of L.defaultNames) {
    if (!existing.some((p) => p.name === name)) return name;
  }
  return L.prizeN(existing.length + 1);
}

export function newPrize(name: string, count = 1, pace: Pace = 'full'): Prize {
  const id =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return { id, name, count, pace, winners: [], cancelled: [] };
}

/** A brand-new setup: one prize, numbers 1 to 600, nothing drawn. */
export function defaultState(): State {
  const first = newPrize(L.defaultNames[0]);
  return {
    min: 1,
    max: 600,
    allowRepeats: false,
    showNumbers: false,
    showHistory: true,
    prizes: [first],
    currentId: first.id,
  };
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

function cleanPrize(raw: unknown): Prize | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<Prize>;
  const wins = (list: unknown): Win[] =>
    Array.isArray(list)
      ? list
          .filter((w): w is Win => !!w && isInt((w as Win).n))
          .map((w) => ({ n: w.n, at: isInt(w.at) ? w.at : Date.now() }))
      : [];
  const winners = wins(p.winners);
  const count = isInt(p.count) ? p.count : 1;
  return {
    id: typeof p.id === 'string' && p.id ? p.id : newPrize('').id,
    name: typeof p.name === 'string' && p.name.trim() ? p.name : L.fallbackName,
    count: Math.min(MAX_WINNERS, Math.max(1, count, winners.length)),
    pace: p.pace === 'quick' || p.pace === 'auto' ? p.pace : 'full',
    winners,
    cancelled: wins(p.cancelled),
  };
}

/** Turn whatever was stored into a state the app can trust. */
function cleanState(raw: unknown, base: State): State {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<State>;
  const min = isInt(s.min) ? s.min : base.min;
  const max = isInt(s.max) && s.max > min ? s.max : min + 1;
  const prizes = Array.isArray(s.prizes)
    ? s.prizes.map(cleanPrize).filter((p): p is Prize => p !== null)
    : base.prizes;
  const currentId = prizes.some((p) => p.id === s.currentId) ? (s.currentId as string) : (prizes[0]?.id ?? null);
  return {
    min,
    max,
    allowRepeats: !!s.allowRepeats,
    showNumbers: !!s.showNumbers,
    showHistory: s.showHistory !== false,
    prizes,
    currentId,
  };
}

/**
 * Whether this browser window is storing what it is given. Private windows and
 * full disks refuse, and the host has to know, because results would be gone
 * when the page closes.
 */
export const storage = {
  ok: true,
  /** Called each time `ok` changes. */
  onChange: null as ((ok: boolean) => void) | null,
};

function stored(ok: boolean): void {
  if (storage.ok === ok) return;
  storage.ok = ok;
  storage.onChange?.(ok);
}

/** Try a write, so a window that cannot save is found before anything is drawn. */
export function checkStorage(): boolean {
  try {
    localStorage.setItem('fancy-lottery/check', '1');
    localStorage.removeItem('fancy-lottery/check');
    stored(true);
  } catch {
    stored(false);
  }
  return storage.ok;
}

/** Everything survives a reload, so an accidental refresh mid-event loses nothing. */
export function loadState(): State {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      return cleanState(JSON.parse(raw), base);
    }

    // Results from the first version of the app, which had no prizes.
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const o = JSON.parse(old) as { min?: number; max?: number; allowRepeats?: boolean; winners?: number[] };
      if (isInt(o.min)) base.min = o.min;
      if (isInt(o.max) && o.max > base.min) base.max = o.max;
      base.allowRepeats = !!o.allowRepeats;
      const winners = Array.isArray(o.winners) ? o.winners.filter(isInt) : [];
      if (winners.length) {
        const earlier = newPrize(L.earlierDraws, winners.length);
        earlier.winners = winners.map((n) => ({ n, at: Date.now() }));
        base.prizes.unshift(earlier);
      }
    }
  } catch {
    // Unreadable data: start fresh rather than refuse to open.
  }
  return base;
}

export function saveState(s: State): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    stored(true);
  } catch {
    // Private windows can refuse storage; the show still runs, and the host is told.
    stored(false);
  }
}

// ---------- History: copies of earlier states the host can go back to ----------

/** What was about to happen when a copy was taken. */
export type Reason = 'reset' | 'clear' | 'back';

export interface Snapshot {
  id: string;
  /** When the copy was taken. */
  at: number;
  /**
   * Why it was taken. Stored as a code so it reads in whatever language is in
   * use later. Copies from before the app spoke several languages hold plain
   * English text instead, which is shown as it is.
   */
  reason: Reason | string;
  state: State;
}

/** The English text older copies were saved with, so they can follow the language too. */
const OLD_REASONS: Record<string, Reason> = {
  'Before a full reset': 'reset',
  'Before clearing results': 'clear',
  'Before going back to an earlier copy': 'back',
};

const HISTORY_KEY = 'fancy-lottery/history/v1';
/** Oldest copies drop off beyond this many. */
export const MAX_SNAPSHOTS = 30;

export function snapshot(state: State, reason: Reason): Snapshot {
  return { id: newPrize('').id, at: Date.now(), reason, state: structuredClone(state) };
}

export function loadHistory(): Snapshot[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((e): e is Snapshot => !!e && typeof e === 'object' && typeof (e as Snapshot).state === 'object')
      .map((e) => ({
        id: typeof e.id === 'string' && e.id ? e.id : newPrize('').id,
        at: isInt(e.at) ? e.at : Date.now(),
        reason: typeof e.reason === 'string' ? (OLD_REASONS[e.reason] ?? e.reason) : '',
        state: cleanState(e.state, defaultState()),
      }));
  } catch {
    return [];
  }
}

export function saveHistory(list: Snapshot[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
  } catch {
    // Storage refused or full; the current state is still saved separately.
  }
}

const pad = (v: number) => String(v).padStart(2, '0');

export function stamp(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** All results as a spreadsheet-friendly table, one row per winner. */
export function toCsv(s: State): string {
  const cell = (v: string | number) => {
    const t = String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const rows = [L.csvHeaders.map(cell).join(',')];
  for (const p of s.prizes) {
    p.winners.forEach((w, i) => rows.push([cell(p.name), i + 1, w.n, cell(L.csvWon), cell(stamp(w.at))].join(',')));
    for (const w of p.cancelled) {
      rows.push([cell(p.name), '', w.n, cell(L.csvCancelled), cell(stamp(w.at))].join(','));
    }
  }
  return rows.join('\r\n') + '\r\n';
}
