import { L, LANGS, type Lang, applyStatic, defaultNamesOf, lang, setLang } from './i18n';
import { Governor, LEVELS } from './quality';
import { secureInt } from './rng';
import { Show } from './show';
import { Stage } from './stage';
import { MAX_STARS, StarField } from './stars';
import {
  MAX_SNAPSHOTS,
  MAX_WINNERS,
  checkStorage,
  defaultState,
  loadHistory,
  loadState,
  newPrize,
  saveHistory,
  saveState,
  snapshot,
  stamp,
  storage,
  suggestName,
  type Pace,
  type Prize,
  type Reason,
  type Snapshot,
  type State,
} from './store';
import { downloadCsv, el, renderBoard, renderHistory } from './views';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('stage');
const panel = $<HTMLFormElement>('panel');
const countLine = $('count');
const langSelect = $<HTMLSelectElement>('lang');
const prizeList = $('prize-list');
const addPrizeButton = $<HTMLButtonElement>('add-prize');
const drawButton = $<HTMLButtonElement>('draw');
const drawLabel = $('draw-label');
const voidButton = $<HTMLButtonElement>('void-current');
const prizeDetails = $('prize-details');
const prizeName = $<HTMLInputElement>('prize-name');
const prizeCount = $<HTMLInputElement>('prize-count');
const paceInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="pace"]'));
const paceHelp = $('pace-help');
const winnerField = $('winner-field');
const winnerChips = $('winner-chips');
const prizeWarning = $('prize-warning');
const removePrizeButton = $<HTMLButtonElement>('remove-prize');
const numbersDetails = $<HTMLDetailsElement>('numbers-details');
const numbersSummary = $('numbers-summary');
const minInput = $<HTMLInputElement>('min');
const maxInput = $<HTMLInputElement>('max');
const rangeError = $('range-error');
const repeatsInput = $<HTMLInputElement>('repeats');
const fullscreenZone = $('fullscreen-zone');
const fullscreenButton = $<HTMLButtonElement>('fullscreen');
const fullscreenLabel = $('fullscreen-label');
const tabs = $('tabs');
const resultsSummary = $('results-summary');
const exportButton = $<HTMLButtonElement>('export');
const clearButton = $<HTMLButtonElement>('clear');
const resetHold = $<HTMLButtonElement>('reset-hold');
const resetConfirm = $('reset-confirm');
const resetCancel = $<HTMLButtonElement>('reset-cancel');
const resetGo = $<HTMLButtonElement>('reset-go');
const archiveSummary = $('archive-summary');
const archiveList = $('archive-list');
const reveal = $('reveal');
const revealNumber = $('reveal-number');
const revealCaption = $('reveal-caption');
const flash = $('flash');
const board = $('board');
const history = $('history');
const notice = $('notice');
const stageHint = $('stage-hint');

/** Seconds a winner stays on screen before an automatic quick draw moves on. */
const AUTO_HOLD = 2.4;

const state = loadState();
/** Copies of earlier states, newest first. */
const archive = loadHistory();
const stage = new Stage(canvas);
let field: StarField;

/** The prize being drawn right now, from the first key press until the camera is back. */
let run: Prize | null = null;
/** The winning number currently on screen, if it still stands. */
let onScreen: number | null = null;
let autoIn = 0;
let paused = false;
/** The prize whose winners are on the big board, while it is up. */
let boardId: string | null = null;
const boardOpen = (): boolean => boardId !== null;
/** The prize whose name is being edited in the list. */
let renamingId: string | null = null;

const current = (): Prize | null => state.prizes.find((p) => p.id === state.currentId) ?? null;
const left = (p: Prize): number => p.count - p.winners.length;
const hasResults = (): boolean => state.prizes.some((p) => p.winners.length + p.cancelled.length > 0);

const show = new Show(stage, {
  onReveal(star) {
    const prize = run;
    if (!prize) return;
    const n = field.min + star;
    prize.winners.push({ n, at: Date.now() });
    saveState(state);
    onScreen = n;
    revealNumber.textContent = String(n);
    revealCaption.textContent =
      prize.count > 1 ? L.caption(prize.name, prize.winners.length, prize.count) : prize.name;
    reveal.style.setProperty('--digits', String(String(n).length));
    reveal.classList.remove('void');
    restart(reveal);
    restart(flash);
    // An automatic prize moves on by itself: to the next winner, or from the last one to the results.
    if (prize.pace !== 'auto') autoIn = 0;
    else if (left(prize) > 0) autoIn = AUTO_HOLD;
    else autoIn = prize.count > 1 ? AUTO_HOLD + 1 : 0;
  },
  onPhase(phase) {
    document.body.dataset.phase = phase;
    if (phase === 'charge') hidePanel();
    if (phase === 'return' || phase === 'hop') {
      reveal.classList.remove('on');
      onScreen = null;
    }
    if (phase === 'idle') run = null;
    refresh();
  },
});
show.showNumbers = state.showNumbers;

/** Re-run a CSS animation by toggling its class. */
function restart(node: HTMLElement): void {
  node.classList.remove('on');
  void node.offsetWidth;
  node.classList.add('on');
}

// ---------- The sky ----------

/** Gold stars are numbers that currently hold a prize. */
function markWon(): void {
  field.won.fill(0);
  for (const p of state.prizes) {
    for (const w of p.winners) {
      const i = w.n - field.min;
      if (i >= 0 && i < field.count) field.won[i] = 1;
    }
  }
}

function buildField(): void {
  field?.dispose();
  field = new StarField(state.min, state.max - state.min + 1, stage.pixelRatio, stage.discTexture);
  markWon();
  stage.scene.add(field.group);
  show.setField(field);
}

/** Numbers that were drawn and then cancelled. They sit out every draw until put back. */
function cancelledNumbers(): Set<number> {
  return new Set(state.prizes.flatMap((p) => p.cancelled.map((w) => w.n)));
}

/**
 * Stars that can still win `prize`. A number never wins the same prize twice,
 * and unless the host allows it, never wins two different prizes either.
 */
function pool(prize: Prize): number[] {
  const own = new Set(prize.winners.map((w) => w.n));
  const out = cancelledNumbers();
  const stars: number[] = [];
  for (let i = 0; i < field.count; i++) {
    const n = field.min + i;
    if (own.has(n) || out.has(n)) continue;
    if (!state.allowRepeats && field.won[i]) continue;
    stars.push(i);
  }
  return stars;
}

// ---------- Drawing ----------

function drawNext(prize: Prize): void {
  const candidates = pool(prize);
  if (candidates.length === 0) {
    autoIn = 0;
    say(L.noNumbersLeft(prize.name));
    return;
  }
  // The winner is decided here, before any animation runs.
  const winner = candidates[secureInt(candidates.length)];
  run = prize;
  if (show.phase === 'idle') {
    paused = false;
    closeBoard();
    show.start(winner, candidates);
  } else {
    show.next(winner, candidates);
  }
}

/** True while a quick prize still has winners to draw and the camera is resting on a star. */
const midRun = (): boolean =>
  show.phase === 'revealed' && !!run && run.pace !== 'full' && left(run) > 0;

/**
 * True while the last winner of a prize with several winners is on screen.
 * The next stop from here is the board with all of them.
 */
const atFinale = (): boolean =>
  show.phase === 'revealed' && !!run && run.count > 1 && left(run) === 0 && onScreen !== null;

/** Pull back from the last winner straight into the board of all results. */
function showResults(): void {
  const prize = run;
  if (!prize) return;
  autoIn = 0;
  show.dismiss();
  openBoard(prize);
}

/** Space bar and the main button. */
function primaryAction(): void {
  // Nothing is drawn while the stage cannot be seen: at startup, or while the graphics are away.
  if (!stage.ready) return;
  if (show.phase === 'idle') {
    if (boardOpen()) return closeBoard();
    const prize = current();
    if (!prize) return say(L.addPrizeToStart);
    if (left(prize) > 0) drawNext(prize);
    else openBoard();
  } else if (show.phase === 'revealed') {
    if (atFinale()) return showResults();
    if (!midRun()) return show.dismiss();
    if (run!.pace === 'auto') {
      paused = !paused;
      if (!paused) autoIn = 0.4;
      refresh();
    } else {
      drawNext(run!);
    }
  }
}

/** Esc: leave whatever is on screen and go back to the galaxy. */
function back(): void {
  if (show.phase === 'revealed') {
    autoIn = 0;
    show.dismiss();
  } else if (boardOpen()) {
    closeBoard();
  }
}

function primaryLabel(): string {
  if (show.phase === 'idle') {
    if (boardOpen()) return L.hideWinners;
    const p = current();
    if (!p) return L.addPrizeFirst;
    if (left(p) === 0) return L.showWinners(p.name);
    return p.count > 1 ? L.drawNth(p.name, p.winners.length + 1, p.count) : L.draw(p.name);
  }
  if (show.phase === 'revealed') {
    if (atFinale()) return L.showAllResults;
    if (!midRun()) return L.backToStars;
    return run!.pace === 'auto' ? (paused ? L.resume : L.pause) : L.nextWinner;
  }
  return L.drawing;
}

// ---------- Cancelling a winner ----------

/** Take a win back. The slot opens up again and the number sits out later draws. */
function cancelWin(prize: Prize, n: number): void {
  const i = prize.winners.findIndex((w) => w.n === n);
  if (i < 0) return;
  prize.winners.splice(i, 1);
  prize.cancelled.push({ n, at: Date.now() });
  saveState(state);
  markWon();
}

/** Let a cancelled number take part in draws again. */
function putBack(prize: Prize, n: number): void {
  prize.cancelled = prize.cancelled.filter((w) => w.n !== n);
  saveState(state);
}

/** Cancel the winner that is on screen right now, in front of the audience. */
function cancelOnScreen(): void {
  if (show.phase !== 'revealed' || !run || onScreen === null) return;
  const n = onScreen;
  cancelWin(run, n);
  onScreen = null;
  reveal.classList.add('void');
  revealCaption.textContent = L.cancelled;
  notice.classList.remove('on');
  // An automatic run carries on to a replacement by itself.
  if (run.pace === 'auto' && !paused) autoIn = 1.6;
  refresh();
}

// ---------- The big board ----------

function paintBoard(prize: Prize): void {
  renderBoard($('board-title'), $('board-numbers'), $('board-note'), prize);
}

function openBoard(prize: Prize | null = current()): void {
  // The board can come up while the camera is still pulling back from the last winner.
  if ((show.phase !== 'idle' && show.phase !== 'return') || !prize) return;
  if (prize.winners.length === 0) return say(L.noWinnersYet(prize.name));
  boardId = prize.id;
  show.curtain = true;
  document.body.classList.add('board-open');
  paintBoard(prize);
  board.hidden = false;
  refresh();
}

function closeBoard(): void {
  if (!boardOpen()) return;
  boardId = null;
  show.curtain = false;
  document.body.classList.remove('board-open');
  board.hidden = true;
  refresh();
}

board.addEventListener('click', closeBoard);

// ---------- Host panel ----------

function selectPrize(id: string): void {
  const prize = state.prizes.find((p) => p.id === id);
  if (show.phase !== 'idle' || !prize) return;
  state.currentId = id;
  armedKey = '';
  saveState(state);
  // With the board up, picking a prize switches the board to it.
  if (boardOpen()) {
    if (prize.winners.length) openBoard(prize);
    else closeBoard();
  }
  refresh();
}

/** The small button waiting for its second click, by key. */
let armedKey = '';
let armedTimer = 0;

/** A small button that asks once more before it acts. */
function askButton(
  key: string,
  label: string,
  question: string,
  action: () => void,
  className = '',
): HTMLButtonElement {
  const armed = armedKey === key;
  const button = el('button', `${className}${armed ? ' armed' : ''}`.trim());
  button.type = 'button';
  button.disabled = show.phase !== 'idle';
  button.append(el('span', '', armed ? question : label));
  button.addEventListener('click', () => {
    window.clearTimeout(armedTimer);
    if (armedKey !== key) {
      armedKey = key;
      armedTimer = window.setTimeout(() => {
        armedKey = '';
        refresh();
      }, 3500);
    } else {
      armedKey = '';
      action();
    }
    refresh();
  });
  return button;
}

function chip(prize: Prize, n: number, kind: 'win' | 'out'): HTMLElement {
  const button =
    kind === 'win'
      ? askButton(`win:${prize.id}:${n}`, String(n), L.cancelN(n), () => cancelWin(prize, n), 'chip')
      : askButton(`out:${prize.id}:${n}`, String(n), L.putBackN(n), () => putBack(prize, n), 'chip cancelled');
  button.title = kind === 'win' ? L.cancelWinnerTitle : L.cancelledChipTitle;
  const item = el('li');
  item.append(button);
  return item;
}

const PENCIL =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.3l2.5 2.5-8.1 8.1-3.2.7.7-3.2z"/></svg>';

function startRename(id: string): void {
  if (show.phase !== 'idle') return;
  renamingId = id;
  refresh();
}

/** The prize list. A row turns into a text box while its prize is being renamed. */
function renderPrizeList(idle: boolean): void {
  // Leave the list alone while the host is typing a name, or the text box would lose its place.
  const typing = prizeList.querySelector('input.rename');
  if (renamingId && typing && document.activeElement === typing) return;

  prizeList.replaceChildren(
    ...state.prizes.map((p, i) => {
      const item = el('li', 'prize-item');

      if (p.id === renamingId && idle) {
        const input = el('input', 'rename');
        input.type = 'text';
        input.maxLength = 40;
        input.value = p.name;
        input.setAttribute('aria-label', L.newNameFor(p.name));
        const finish = (keep: boolean) => {
          if (renamingId !== p.id) return;
          renamingId = null;
          const name = input.value.trim();
          if (keep && name) {
            p.name = name;
            saveState(state);
          }
          refresh();
        };
        input.addEventListener('keydown', (e) => {
          // These keys belong to the text box. Without this, Enter would also reach the stage and start a draw.
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            finish(e.key === 'Enter');
          }
        });
        input.addEventListener('blur', () => finish(true));
        item.append(input);
        queueMicrotask(() => {
          input.focus();
          input.select();
        });
        return item;
      }

      const row = el('button', 'prize-row');
      row.type = 'button';
      row.disabled = !idle;
      row.setAttribute('aria-pressed', String(p.id === state.currentId));
      if (left(p) === 0) row.classList.add('done');
      row.append(el('span', 'name', p.name), el('span', 'progress', `${p.winners.length} / ${p.count}`));
      if (i < 9) row.append(el('kbd', '', String(i + 1)));
      row.addEventListener('click', () => selectPrize(p.id));
      row.addEventListener('dblclick', () => startRename(p.id));

      const rename = el('button', 'rename-button');
      rename.type = 'button';
      rename.disabled = !idle;
      rename.title = L.rename;
      rename.setAttribute('aria-label', L.renameNamed(p.name));
      rename.innerHTML = PENCIL;
      rename.addEventListener('click', () => startRename(p.id));

      item.append(row, rename);
      return item;
    }),
  );
}

// ---------- History: copies of earlier states ----------

/** Is there anything here the host could miss once it is wiped? */
function worthKeeping(): boolean {
  const fresh = defaultState();
  const only = state.prizes[0];
  return (
    hasResults() ||
    state.prizes.length !== 1 ||
    only.name !== fresh.prizes[0].name ||
    only.count !== 1 ||
    state.min !== fresh.min ||
    state.max !== fresh.max
  );
}

/** Save a copy of the current state under History. Returns false when there was nothing worth saving. */
function keepCopy(reason: Reason): boolean {
  if (!worthKeeping()) return false;
  archive.unshift(snapshot(state, reason));
  archive.length = Math.min(archive.length, MAX_SNAPSHOTS);
  saveHistory(archive);
  return true;
}

/** Swap in a whole different state and rebuild everything that depends on it. */
function adopt(next: State): void {
  closeBoard();
  armedKey = '';
  renamingId = null;
  Object.assign(state, next);
  saveState(state);
  show.showNumbers = state.showNumbers;
  syncInputs();
  buildField();
  refresh();
}

function goBack(entry: Snapshot): void {
  if (show.phase !== 'idle') return;
  const kept = keepCopy('back');
  adopt(structuredClone(entry.state));
  say(L.backToCopy(stamp(entry.at).slice(0, 16), kept));
}

function renderArchive(): void {
  archiveSummary.textContent = archive.length ? L.savedCount(archive.length) : '';
  if (archive.length === 0) {
    archiveList.replaceChildren(el('li', 'empty', L.nothingSaved));
    return;
  }
  archiveList.replaceChildren(
    ...archive.map((entry) => {
      const s = entry.state;
      const winners = s.prizes.reduce((sum, p) => sum + p.winners.length, 0);
      const item = el('li');
      const buttons = el('div', 'buttons');
      buttons.append(
        askButton(`back:${entry.id}`, L.goBack, L.goBackAsk, () => goBack(entry)),
        askButton(
          `drop:${entry.id}`,
          L.remove,
          L.removeAsk,
          () => {
            archive.splice(archive.indexOf(entry), 1);
            saveHistory(archive);
          },
          'danger',
        ),
      );
      item.append(
        el('span', 'when', stamp(entry.at).slice(0, 16)),
        buttons,
        el(
          'span',
          'what',
          L.snapshotLine(
            (L.reasons as Record<string, string>)[entry.reason] ?? entry.reason,
            s.prizes.length,
            winners,
            s.min,
            s.max,
          ),
        ),
      );
      return item;
    }),
  );
}

/** Bring every control in line with the current state. Safe to call at any time. */
function refresh(): void {
  const idle = show.phase === 'idle';
  const prize = current();

  // Head: how many numbers can still be drawn.
  const total = field.count;
  const out = cancelledNumbers();
  let free = 0;
  for (let i = 0; i < total; i++) {
    if (out.has(field.min + i)) continue;
    if (!state.allowRepeats && field.won[i]) continue;
    free++;
  }
  countLine.textContent = free === total ? L.countAll(total) : L.countLeft(free, total);

  // Prizes
  renderPrizeList(idle);
  addPrizeButton.disabled = !idle;

  // Main action
  drawButton.disabled = !((idle && !!prize) || show.phase === 'revealed');
  drawLabel.textContent = primaryLabel();
  voidButton.hidden = !(show.phase === 'revealed' && onScreen !== null);
  // An automatic prize goes to the results by itself, so it needs no prompt.
  stageHint.classList.toggle('on', atFinale() && run!.pace !== 'auto');

  // Prize settings
  prizeDetails.hidden = !prize;
  if (prize) {
    if (document.activeElement !== prizeName) prizeName.value = prize.name;
    if (document.activeElement !== prizeCount) prizeCount.value = String(prize.count);
    prizeCount.min = String(Math.max(1, prize.winners.length));
    for (const input of paceInputs) input.checked = input.value === prize.pace;
    paceHelp.textContent = L.paceHelp[prize.pace];
    winnerField.hidden = prize.winners.length + prize.cancelled.length === 0;
    winnerChips.replaceChildren(
      ...prize.winners.map((w) => chip(prize, w.n, 'win')),
      ...prize.cancelled.map((w) => chip(prize, w.n, 'out')),
    );
  }
  prizeName.disabled = prizeCount.disabled = !idle;
  for (const input of paceInputs) input.disabled = !idle;
  removePrizeButton.disabled = !idle || !prize;

  const stillNeeded = state.prizes.reduce((sum, p) => sum + left(p), 0);
  const short = !state.allowRepeats && stillNeeded > free;
  prizeWarning.hidden = !short;
  prizeWarning.textContent = short ? L.prizeShort(stillNeeded, free) : '';

  fullscreenLabel.textContent = document.fullscreenElement ? L.leaveFullscreen : L.fullscreen;

  // Numbers
  numbersSummary.textContent = L.range(state.min, state.max);
  minInput.disabled = maxInput.disabled = repeatsInput.disabled = !idle;

  // Results and history
  const won = state.prizes.reduce((sum, p) => sum + p.winners.length, 0);
  const cancelled = state.prizes.reduce((sum, p) => sum + p.cancelled.length, 0);
  resultsSummary.textContent =
    won + cancelled === 0 ? L.resultsNone(storage.ok) : L.resultsSome(won, cancelled, storage.ok);
  resultsSummary.classList.toggle('error', !storage.ok);
  exportButton.disabled = !hasResults();
  clearButton.disabled = !idle || !hasResults();
  resetHold.disabled = !idle;
  if (!idle) closeResetConfirm();
  renderArchive();

  renderHistory(history, state, openBoard);
  if (boardOpen()) {
    const shown = state.prizes.find((p) => p.id === boardId);
    if (shown && shown.winners.length) paintBoard(shown);
    else closeBoard();
  }
}

function applyRange(): void {
  const min = Number(minInput.value);
  const max = Number(maxInput.value);
  let problem = '';
  if (
    minInput.value.trim() === '' ||
    maxInput.value.trim() === '' ||
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max)
  ) {
    problem = L.errWhole;
  } else if (max <= min) {
    problem = L.errOrder;
  } else if (max - min + 1 > MAX_STARS) {
    problem = L.errTooMany(MAX_STARS, max - min + 1);
  }
  rangeError.textContent = problem;
  rangeError.hidden = !problem;
  if (problem || show.phase !== 'idle') return;
  if (min === state.min && max === state.max) return;
  state.min = min;
  state.max = max;
  saveState(state);
  buildField();
  refresh();
}
for (const input of [minInput, maxInput]) input.addEventListener('change', applyRange);

// ---------- Language ----------

for (const l of LANGS) langSelect.append(new Option(l.label, l.id));
langSelect.value = lang;

function changeLang(next: Lang): void {
  if (next === lang) return;
  // A prize that still has its built-in name follows the language. One the host named stays as typed.
  const before = defaultNamesOf(lang);
  const after = defaultNamesOf(next);
  for (const p of state.prizes) {
    const i = before.indexOf(p.name);
    if (i >= 0) p.name = after[i];
  }
  saveState(state);
  setLang(next);
  armedKey = '';
  applyStatic();
  applyRange();
  refresh();
}
langSelect.addEventListener('change', () => {
  changeLang(langSelect.value as Lang);
  langSelect.blur();
});

// The Numbers section can be folded away once the range is set. The choice survives a reload.
const NUMBERS_FOLD_KEY = 'fancy-lottery/numbers-folded';
try {
  numbersDetails.open = localStorage.getItem(NUMBERS_FOLD_KEY) !== '1';
} catch {
  // Storage refused: the section just starts open.
}
numbersDetails.addEventListener('toggle', () => {
  try {
    localStorage.setItem(NUMBERS_FOLD_KEY, numbersDetails.open ? '0' : '1');
  } catch {
    // Not remembered, but it still folds.
  }
});

repeatsInput.addEventListener('change', () => {
  state.allowRepeats = repeatsInput.checked;
  saveState(state);
  refresh();
});

prizeName.addEventListener('input', () => {
  const prize = current();
  if (!prize) return;
  prize.name = prizeName.value.trim() || L.fallbackName;
  saveState(state);
  refresh();
});

prizeCount.addEventListener('change', () => {
  const prize = current();
  if (!prize) return;
  const wanted = Math.round(Number(prizeCount.value));
  const floor = Math.max(1, prize.winners.length);
  prize.count = Math.min(MAX_WINNERS, Math.max(floor, Number.isFinite(wanted) ? wanted : floor));
  prizeCount.value = String(prize.count);
  saveState(state);
  refresh();
});

for (const input of paceInputs) {
  input.addEventListener('change', () => {
    const prize = current();
    if (!prize || !input.checked) return;
    prize.pace = input.value as Pace;
    saveState(state);
    refresh();
  });
}

addPrizeButton.addEventListener('click', () => {
  const prize = newPrize(suggestName(state.prizes));
  state.prizes.push(prize);
  state.currentId = prize.id;
  saveState(state);
  refresh();
});

/**
 * A button that asks once more before doing something that loses results.
 * `question` returns the confirmation text, or null when there is nothing to lose.
 */
function confirmTwice(button: HTMLButtonElement, question: () => string | null, action: () => void): void {
  let timer = 0;
  let content: Node[] = [];
  const disarm = () => {
    window.clearTimeout(timer);
    if (!button.classList.contains('armed')) return;
    button.classList.remove('armed');
    button.replaceChildren(...content);
  };
  button.addEventListener('click', () => {
    if (!button.classList.contains('armed')) {
      const q = question();
      if (q !== null) {
        content = Array.from(button.childNodes);
        button.classList.add('armed');
        button.textContent = q;
        timer = window.setTimeout(disarm, 3500);
        return;
      }
    }
    disarm();
    action();
  });
}

confirmTwice(
  voidButton,
  () => {
    if (onScreen === null) return null;
    say(L.pressAgainCancel(onScreen));
    return L.cancelN(onScreen);
  },
  cancelOnScreen,
);

confirmTwice(
  removePrizeButton,
  () => {
    const p = current();
    const n = p ? p.winners.length + p.cancelled.length : 0;
    return n > 0 ? L.removeLose(n) : null;
  },
  () => {
    const i = state.prizes.findIndex((p) => p.id === state.currentId);
    if (i < 0) return;
    state.prizes.splice(i, 1);
    state.currentId = (state.prizes[i] ?? state.prizes[i - 1])?.id ?? null;
    saveState(state);
    markWon();
    refresh();
  },
);

confirmTwice(
  clearButton,
  () => {
    const n = state.prizes.reduce((sum, p) => sum + p.winners.length + p.cancelled.length, 0);
    return L.clearAsk(n);
  },
  () => {
    keepCopy('clear');
    for (const p of state.prizes) {
      p.winners = [];
      p.cancelled = [];
    }
    saveState(state);
    markWon();
    refresh();
    say(L.resultsCleared);
  },
);

// ---------- Full reset: hold the button, then press once more to confirm ----------

const HOLD_MS = 1500;
/** The confirmation puts itself away if nobody answers it. */
const CONFIRM_MS = 8000;
let holdTimer = 0;
let confirmTimer = 0;
/** When the confirmation came up. A press in the first moment is the hold being let go, not an answer. */
let confirmShownAt = 0;
/** Set when the hold was done with the keyboard, so focus can land on the confirmation once the key is up. */
let focusOnRelease = false;

function startHold(byKey = false): void {
  if (resetHold.disabled || holdTimer) return;
  resetHold.classList.add('holding');
  holdTimer = window.setTimeout(() => {
    holdTimer = 0;
    resetHold.classList.remove('holding');
    resetHold.hidden = true;
    resetConfirm.hidden = false;
    // The question may open below the edge of the page; bring its buttons into view.
    resetConfirm.scrollIntoView({ block: 'nearest' });
    confirmShownAt = performance.now();
    focusOnRelease = byKey;
    confirmTimer = window.setTimeout(closeResetConfirm, CONFIRM_MS);
  }, HOLD_MS);
}

function endHold(): void {
  if (!holdTimer) return;
  window.clearTimeout(holdTimer);
  holdTimer = 0;
  resetHold.classList.remove('holding');
  say(L.keepHolding);
}

function closeResetConfirm(): void {
  window.clearTimeout(confirmTimer);
  focusOnRelease = false;
  if (resetConfirm.hidden) return;
  resetConfirm.hidden = true;
  resetHold.hidden = false;
}

function fullReset(): void {
  if (show.phase !== 'idle' || resetConfirm.hidden) return;
  if (performance.now() - confirmShownAt < 400) return;
  closeResetConfirm();
  const kept = keepCopy('reset');
  adopt(defaultState());
  say(L.everythingReset(kept));
}

resetHold.addEventListener('pointerdown', (e) => {
  if (e.button === 0) startHold();
});
for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) {
  resetHold.addEventListener(type, endHold);
}
resetHold.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
    e.preventDefault();
    startHold(true);
  }
});
resetHold.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') endHold();
});
// After a keyboard hold, wait for the key to come up before focusing the safe answer,
// or the same key press would answer the question.
document.addEventListener('keyup', (e) => {
  if (!focusOnRelease || (e.key !== ' ' && e.key !== 'Enter')) return;
  focusOnRelease = false;
  if (!resetConfirm.hidden) resetCancel.focus();
});
resetGo.addEventListener('click', fullReset);
resetCancel.addEventListener('click', closeResetConfirm);

// ---------- The two pages of the panel ----------

type Tab = 'setup' | 'results';
const TABS: Tab[] = ['setup', 'results'];

function selectTab(tab: Tab, focus = false): void {
  for (const name of TABS) {
    const button = $(`tab-${name}`);
    const on = name === tab;
    button.setAttribute('aria-selected', String(on));
    button.tabIndex = on ? 0 : -1;
    $(`page-${name}`).hidden = !on;
    if (on && focus) button.focus();
  }
  if (tab !== 'results') closeResetConfirm();
}
for (const name of TABS) $(`tab-${name}`).addEventListener('click', () => selectTab(name));
tabs.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  const now = TABS.findIndex((name) => $(`tab-${name}`).getAttribute('aria-selected') === 'true');
  selectTab(TABS[(now + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length], true);
});

exportButton.addEventListener('click', () => downloadCsv(state));

function setShowNumbers(on: boolean): void {
  state.showNumbers = show.showNumbers = on;
  saveState(state);
  refresh();
}

function setShowHistory(on: boolean): void {
  state.showHistory = on;
  saveState(state);
  refresh();
}

drawButton.addEventListener('click', primaryAction);

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => say(L.fullscreenBlocked));
}
fullscreenButton.addEventListener('click', (e) => {
  toggleFullscreen();
  // After a mouse click, hand the keyboard back to the stage so Space keeps drawing.
  if (e.detail > 0) fullscreenButton.blur();
});
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement;
  // In full screen the button hides until the mouse is over its corner.
  document.body.classList.toggle('fullscreen', full);
  refresh();
});

// After a mouse click, hand the keyboard back to the stage so Space keeps drawing.
// Boxes the host types in keep their focus, and so does anything reached with Tab.
panel.addEventListener('click', (e) => {
  if (e.detail === 0) return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !panel.contains(active)) return;
  if (active instanceof HTMLInputElement && (active.type === 'text' || active.type === 'number')) return;
  // An open menu must keep its focus, or it would close under the mouse.
  if (active instanceof HTMLSelectElement) return;
  active.blur();
});

history.addEventListener('click', (e) => {
  if (e.detail > 0 && document.activeElement instanceof HTMLElement) document.activeElement.blur();
});

let noticeTimer = 0;
/** Show a message at the bottom of the stage. Pass Infinity to keep it up until the next one. */
function say(message: string, ms = 5000): void {
  notice.textContent = message;
  notice.classList.add('on');
  window.clearTimeout(noticeTimer);
  if (Number.isFinite(ms)) noticeTimer = window.setTimeout(() => notice.classList.remove('on'), ms);
}

// The panel shows only while the mouse is over its corner of the screen, so the
// projector normally shows nothing but the stage. Space hides it too.
let keepHidden = false;
/** True from startup until the host first finds the panel, so it is not whisked away unseen. */
let introducing = true;
let cursorTimer = 0;

function overPanelArea(x: number, y: number): boolean {
  const r = panel.getBoundingClientRect();
  return x >= 0 && y >= 0 && x <= r.right + 28 && y <= r.bottom + 28;
}

/** Is the host in the middle of typing into one of the panel's boxes? */
function typingInPanel(): boolean {
  const a = document.activeElement;
  if (!a || !panel.contains(a)) return false;
  // An open language menu counts too: the mouse leaves the panel while picking from it.
  if (a instanceof HTMLSelectElement) return true;
  return a instanceof HTMLInputElement && (a.type === 'text' || a.type === 'number');
}

function showPanel(): void {
  if (keepHidden) return;
  if (show.phase !== 'idle' && show.phase !== 'revealed') return;
  document.body.classList.add('awake');
}

function hidePanel(): void {
  introducing = false;
  closeResetConfirm();
  const a = document.activeElement;
  if (a instanceof HTMLElement && panel.contains(a)) a.blur();
  document.body.classList.remove('awake');
}

function followMouse(e: PointerEvent): void {
  // The cursor comes back with any movement and goes away again when the mouse rests.
  document.body.classList.remove('mouse-idle');
  window.clearTimeout(cursorTimer);
  cursorTimer = window.setTimeout(() => document.body.classList.add('mouse-idle'), 2500);

  if (overPanelArea(e.clientX, e.clientY)) {
    introducing = false;
    showPanel();
  } else if (!introducing && !typingInPanel()) {
    hidePanel();
  }
}
window.addEventListener('pointermove', followMouse);
window.addEventListener('pointerdown', followMouse);

// Leaving the window altogether counts as leaving the panel's corner.
document.documentElement.addEventListener('mouseleave', () => {
  if (!introducing && !typingInPanel()) hidePanel();
});

// Enter inside the panel must never submit the form and reload the page.
panel.addEventListener('submit', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const target = e.target;
  // A key already handled by a control, or pressed in one that has just gone away, is not for the stage.
  if (e.defaultPrevented || (target instanceof Node && !target.isConnected)) return;
  // Anything focused inside the panel keeps its normal keyboard behaviour.
  if (
    target instanceof HTMLElement &&
    (panel.contains(target) || history.contains(target) || fullscreenZone.contains(target))
  ) {
    const typing = target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'number');
    if (typing && (e.key === 'Enter' || e.key === 'Escape')) target.blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  switch (e.key) {
    case ' ':
    case 'Enter':
      e.preventDefault();
      if (e.repeat) break;
      hidePanel();
      primaryAction();
      break;
    case 'Escape':
      back();
      break;
    case 'Delete':
    case 'Backspace':
      if (!e.repeat && !voidButton.hidden) voidButton.click();
      break;
    case 'f':
    case 'F':
      toggleFullscreen();
      break;
    case 'n':
    case 'N':
      setShowNumbers(!state.showNumbers);
      break;
    case 'w':
    case 'W':
      setShowHistory(!state.showHistory);
      // Nothing on screen changes while there are no winners yet, so say what happened.
      say(state.showHistory ? L.winnersListOn : L.winnersListOff);
      break;
    case 'b':
    case 'B':
      if (boardOpen()) closeBoard();
      else openBoard();
      break;
    case 'h':
    case 'H':
      keepHidden = !keepHidden;
      if (keepHidden) hidePanel();
      say(keepHidden ? L.panelStaysHidden : L.panelShowsAgain);
      break;
    default:
      // 1 to 9 pick the prize the next draw is for.
      if (/^[1-9]$/.test(e.key)) {
        const prize = state.prizes[Number(e.key) - 1];
        if (prize) selectPrize(prize.id);
      }
  }
});

// ---------- Keeping the stage healthy ----------

// Dust is drawn as points whose size is in pixels, so it follows the drawing resolution.
stage.onPixelRatio = (pixelRatio) => field?.setPixelRatio(pixelRatio);

// The canvas fades in once the sky is painted, at startup and whenever the graphics come back.
stage.onReady = (ready) => {
  document.body.classList.toggle('stage-ready', ready);
  if (ready) governor.reset();
};

// The browser can take the graphics away mid-show. Say so, and say when they are back.
let contextTimer = 0;
stage.onContext = (state) => {
  window.clearTimeout(contextTimer);
  if (state === 'restored') return say(L.graphicsBack);
  say(L.graphicsLost, Infinity);
  // Usually they return within a second. If they do not, only a reload will help.
  contextTimer = window.setTimeout(() => say(L.graphicsGone(storage.ok), Infinity), 6000);
};

// Results that cannot be saved are the one thing the host must hear about at once.
storage.onChange = (ok) => {
  if (!ok) say(L.notSaved, 12000);
  if (field) refresh();
};

/** Lowers the drawing resolution when the machine cannot keep the stage smooth. */
const governor = new Governor();
let toldSlow = false;

function applyQuality(): void {
  stage.setQuality(LEVELS[governor.level]);
  // The frosted panels are re-blurred on every frame; plain ones cost nothing.
  document.body.classList.toggle('lite', governor.level > 0);
}
window.addEventListener('resize', () => {
  // A different window size is a different amount of work: start again from the best picture.
  if (governor.level === 0) return governor.reset();
  governor.level = 0;
  governor.reset();
  applyQuality();
});

// ---------- Start ----------

/** Advance everything by `dt` seconds and draw a frame. */
function step(dt: number): void {
  // The show stands still while the stage cannot be seen, so nothing is revealed to a black screen.
  if (stage.ready) {
    // An automatic prize moves on by itself after a short hold on each winner.
    if (autoIn > 0 && !paused && (midRun() || atFinale())) {
      autoIn -= dt;
      if (autoIn <= 0) {
        if (midRun()) drawNext(run!);
        else showResults();
      }
    }
    show.update(dt);
  }
  stage.render(dt, show.clock);
}

/** Fill the plain inputs from the state. */
function syncInputs(): void {
  minInput.value = String(state.min);
  maxInput.value = String(state.max);
  rangeError.hidden = true;
  repeatsInput.checked = state.allowRepeats;
}

async function boot(): Promise<void> {
  applyStatic();
  syncInputs();

  // The star labels are painted with the display face, so wait for it.
  try {
    await document.fonts.load('600 34px "Unbounded Variable"');
  } catch {
    // Labels fall back to the system face.
  }

  buildField();
  refresh();
  checkStorage();
  // Open once at startup so the host sees where the panel lives.
  showPanel();

  let last = performance.now();
  const frame = (now: number) => {
    // Ask for the next frame first, so one bad frame can never stop the show.
    requestAnimationFrame(frame);
    const real = (now - last) / 1000;
    last = now;
    // Trying a sharper picture can cost a few rough frames, so never in the middle of a draw.
    const calm = show.phase === 'idle' || show.phase === 'revealed';
    if (stage.ready && governor.sample(real, calm)) applyQuality();
    if (governor.struggling && !toldSlow) {
      toldSlow = true;
      say(L.slowMachine, 12000);
    }
    step(Math.min(0.05, real));
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) {
    Object.assign(window, {
      __lottery: {
        show,
        stage,
        state,
        step,
        governor,
        get field() {
          return field;
        },
      },
    });
  }
}

/** Settles once the app is running; the entry file waits on it to catch a failed start. */
export const ready = boot();
