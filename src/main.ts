import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import './style.css';
import { secureInt } from './rng';
import { Show } from './show';
import { Stage } from './stage';
import { MAX_STARS, StarField } from './stars';
import { MAX_WINNERS, loadState, newPrize, saveState, suggestName, type Pace, type Prize } from './store';
import { downloadCsv, el, renderBoard, renderHistory } from './views';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('stage');
const panel = $<HTMLFormElement>('panel');
const countLine = $('count');
const prizeList = $('prize-list');
const addPrizeButton = $<HTMLButtonElement>('add-prize');
const drawButton = $<HTMLButtonElement>('draw');
const drawLabel = $('draw-label');
const voidButton = $<HTMLButtonElement>('void-current');
const prizeDetails = $<HTMLDetailsElement>('prize-details');
const prizeName = $<HTMLInputElement>('prize-name');
const prizeCount = $<HTMLInputElement>('prize-count');
const paceInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="pace"]'));
const paceHelp = $('pace-help');
const winnerField = $('winner-field');
const winnerChips = $('winner-chips');
const prizeWarning = $('prize-warning');
const removePrizeButton = $<HTMLButtonElement>('remove-prize');
const numbersSummary = $('numbers-summary');
const minInput = $<HTMLInputElement>('min');
const maxInput = $<HTMLInputElement>('max');
const rangeError = $('range-error');
const repeatsInput = $<HTMLInputElement>('repeats');
const historyToggle = $<HTMLInputElement>('history-toggle');
const numbersInput = $<HTMLInputElement>('numbers');
const boardButton = $<HTMLButtonElement>('board-button');
const boardLabel = $('board-label');
const fullscreenButton = $<HTMLButtonElement>('fullscreen');
const fullscreenLabel = $('fullscreen-label');
const exportButton = $<HTMLButtonElement>('export');
const clearButton = $<HTMLButtonElement>('clear');
const reveal = $('reveal');
const revealNumber = $('reveal-number');
const revealCaption = $('reveal-caption');
const flash = $('flash');
const board = $('board');
const history = $('history');
const notice = $('notice');

/** Seconds a winner stays on screen before an automatic quick draw moves on. */
const AUTO_HOLD = 2.4;

const PACE_HELP: Record<Pace, string> = {
  full: 'Every winner gets the whole build-up.',
  quick: 'The first winner gets the whole build-up. After that, Space flies straight to the next one.',
  auto: 'The first winner gets the whole build-up. After that the camera flies on by itself, and Space pauses it.',
};

const state = loadState();
const stage = new Stage(canvas);
let field: StarField;

/** The prize being drawn right now, from the first key press until the camera is back. */
let run: Prize | null = null;
/** The winning number currently on screen, if it still stands. */
let onScreen: number | null = null;
let autoIn = 0;
let paused = false;
let boardOpen = false;

const current = (): Prize | null => state.prizes.find((p) => p.id === state.currentId) ?? null;
const left = (p: Prize): number => p.count - p.winners.length;
const hasResults = (): boolean => state.prizes.some((p) => p.winners.length + p.cancelled.length > 0);
const plural = (n: number, word: string): string => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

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
      prize.count > 1 ? `${prize.name}, ${prize.winners.length} of ${prize.count}` : prize.name;
    reveal.style.setProperty('--digits', String(String(n).length));
    reveal.classList.remove('void');
    restart(reveal);
    restart(flash);
    autoIn = prize.pace === 'auto' && left(prize) > 0 ? AUTO_HOLD : 0;
  },
  onPhase(phase) {
    document.body.dataset.phase = phase;
    if (phase === 'charge') sleep(true);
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
  field = new StarField(state.min, state.max - state.min + 1, stage.pixelRatio);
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
    say(`No numbers are left for ${prize.name}. Widen the range, or let a number win more than one prize.`);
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

/** Space bar and the main button. */
function primaryAction(): void {
  if (show.phase === 'idle') {
    if (boardOpen) return closeBoard();
    const prize = current();
    if (!prize) return say('Add a prize to start drawing.');
    if (left(prize) > 0) drawNext(prize);
    else openBoard();
  } else if (show.phase === 'revealed') {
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
  } else if (boardOpen) {
    closeBoard();
  }
}

function primaryLabel(): string {
  if (show.phase === 'idle') {
    if (boardOpen) return 'Hide winners';
    const p = current();
    if (!p) return 'Add a prize first';
    if (left(p) === 0) return `Show ${p.name} winners`;
    return p.count > 1 ? `Draw ${p.name} (${p.winners.length + 1} of ${p.count})` : `Draw ${p.name}`;
  }
  if (show.phase === 'revealed') {
    if (!midRun()) return 'Back to the stars';
    return run!.pace === 'auto' ? (paused ? 'Resume' : 'Pause') : 'Next winner';
  }
  return 'Drawing…';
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
  revealCaption.textContent = 'Cancelled';
  notice.classList.remove('on');
  // An automatic run carries on to a replacement by itself.
  if (run.pace === 'auto' && !paused) autoIn = 1.6;
  refresh();
}

// ---------- The big board ----------

function paintBoard(prize: Prize): void {
  renderBoard($('board-title'), $('board-numbers'), $('board-note'), prize);
}

function openBoard(): void {
  const prize = current();
  if (show.phase !== 'idle' || !prize) return;
  if (prize.winners.length === 0) return say(`${prize.name} has no winners yet.`);
  boardOpen = true;
  show.curtain = true;
  document.body.classList.add('board-open');
  paintBoard(prize);
  board.hidden = false;
  refresh();
}

function closeBoard(): void {
  if (!boardOpen) return;
  boardOpen = false;
  show.curtain = false;
  document.body.classList.remove('board-open');
  board.hidden = true;
  refresh();
}

// ---------- Host panel ----------

function selectPrize(id: string): void {
  if (show.phase !== 'idle' || !state.prizes.some((p) => p.id === id)) return;
  state.currentId = id;
  armedChip = '';
  saveState(state);
  refresh();
}

/** The chip waiting for its second click, as "win:470" or "out:470". */
let armedChip = '';
let chipTimer = 0;

function chip(prize: Prize, n: number, kind: 'win' | 'out'): HTMLElement {
  const key = `${kind}:${n}`;
  const armed = armedChip === key;
  const button = el('button', `chip${kind === 'out' ? ' cancelled' : ''}${armed ? ' armed' : ''}`);
  button.type = 'button';
  button.disabled = show.phase !== 'idle';
  button.append(el('span', '', armed ? (kind === 'win' ? `Cancel ${n}?` : `Put ${n} back?`) : String(n)));
  button.title = kind === 'win' ? 'Cancel this winner' : 'Cancelled. Click to let it take part in draws again.';
  button.addEventListener('click', () => {
    window.clearTimeout(chipTimer);
    if (!armed) {
      armedChip = key;
      chipTimer = window.setTimeout(() => {
        armedChip = '';
        refresh();
      }, 3500);
    } else {
      armedChip = '';
      if (kind === 'win') cancelWin(prize, n);
      else putBack(prize, n);
    }
    refresh();
  });
  const item = el('li');
  item.append(button);
  return item;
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
  countLine.textContent =
    free === total ? plural(total, 'number') : `${free.toLocaleString()} of ${total.toLocaleString()} numbers left`;

  // Prizes
  prizeList.replaceChildren(
    ...state.prizes.map((p, i) => {
      const row = el('button', 'prize-row');
      row.type = 'button';
      row.disabled = !idle;
      row.setAttribute('aria-pressed', String(p.id === state.currentId));
      if (left(p) === 0) row.classList.add('done');
      row.append(el('span', 'name', p.name), el('span', 'progress', `${p.winners.length} / ${p.count}`));
      if (i < 9) row.append(el('kbd', '', String(i + 1)));
      row.addEventListener('click', () => selectPrize(p.id));
      const item = el('li');
      item.append(row);
      return item;
    }),
  );
  addPrizeButton.disabled = !idle;

  // Main action
  drawButton.disabled = !((idle && !!prize) || show.phase === 'revealed');
  drawLabel.textContent = primaryLabel();
  voidButton.hidden = !(show.phase === 'revealed' && onScreen !== null);

  // Prize settings
  prizeDetails.hidden = !prize;
  if (prize) {
    if (document.activeElement !== prizeName) prizeName.value = prize.name;
    if (document.activeElement !== prizeCount) prizeCount.value = String(prize.count);
    prizeCount.min = String(Math.max(1, prize.winners.length));
    for (const input of paceInputs) input.checked = input.value === prize.pace;
    paceHelp.textContent = PACE_HELP[prize.pace];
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
  prizeWarning.textContent = short
    ? `These prizes still need ${plural(stillNeeded, 'winner')}, but only ${plural(free, 'number')} can still be drawn.`
    : '';

  // Numbers
  numbersSummary.textContent = `${state.min} to ${state.max}`;
  minInput.disabled = maxInput.disabled = repeatsInput.disabled = !idle;

  // Stage and results
  boardButton.disabled = !idle || !prize || prize.winners.length === 0;
  boardLabel.textContent = boardOpen ? 'Hide winners' : 'All winners';
  exportButton.disabled = !hasResults();
  clearButton.disabled = !idle || !hasResults();

  renderHistory(history, state);
  if (boardOpen) {
    if (prize && prize.winners.length) paintBoard(prize);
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
    problem = 'Enter a whole number in both boxes.';
  } else if (max <= min) {
    problem = '“To” has to be larger than “From”.';
  } else if (max - min + 1 > MAX_STARS) {
    problem = `One sky holds up to ${MAX_STARS.toLocaleString()} numbers. This range has ${(max - min + 1).toLocaleString()}.`;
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

repeatsInput.addEventListener('change', () => {
  state.allowRepeats = repeatsInput.checked;
  saveState(state);
  refresh();
});

prizeName.addEventListener('input', () => {
  const prize = current();
  if (!prize) return;
  prize.name = prizeName.value.trim() || 'Prize';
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
  prizeDetails.open = true;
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
    say(`Press again to cancel ${onScreen}.`);
    return `Cancel ${onScreen}?`;
  },
  cancelOnScreen,
);

confirmTwice(
  removePrizeButton,
  () => {
    const p = current();
    const n = p ? p.winners.length + p.cancelled.length : 0;
    return n > 0 ? `Remove it and lose ${plural(n, 'result')}?` : null;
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
    return `Clear ${plural(n, 'result')}?`;
  },
  () => {
    for (const p of state.prizes) {
      p.winners = [];
      p.cancelled = [];
    }
    saveState(state);
    markWon();
    refresh();
  },
);

exportButton.addEventListener('click', () => downloadCsv(state));

function setShowNumbers(on: boolean): void {
  state.showNumbers = show.showNumbers = numbersInput.checked = on;
  saveState(state);
}
numbersInput.addEventListener('change', () => setShowNumbers(numbersInput.checked));

function setShowHistory(on: boolean): void {
  state.showHistory = historyToggle.checked = on;
  saveState(state);
  refresh();
}
historyToggle.addEventListener('change', () => setShowHistory(historyToggle.checked));

drawButton.addEventListener('click', primaryAction);

boardButton.addEventListener('click', () => {
  if (boardOpen) closeBoard();
  else openBoard();
});

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => say('This browser blocked full screen.'));
}
fullscreenButton.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  fullscreenLabel.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
});

// After a mouse click, hand the keyboard back to the stage so Space keeps drawing.
// Boxes the host types in keep their focus, and so does anything reached with Tab.
panel.addEventListener('click', (e) => {
  if (e.detail === 0) return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !panel.contains(active)) return;
  if (active instanceof HTMLInputElement && (active.type === 'text' || active.type === 'number')) return;
  active.blur();
});

let noticeTimer = 0;
function say(message: string): void {
  notice.textContent = message;
  notice.classList.add('on');
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => notice.classList.remove('on'), 5000);
}

// The panel and the cursor disappear when the mouse rests, so the projector shows only the stage.
let sleepTimer = 0;
let keepHidden = false;
function wake(): void {
  if (keepHidden) return;
  if (show.phase !== 'idle' && show.phase !== 'revealed') return;
  document.body.classList.add('awake');
  window.clearTimeout(sleepTimer);
  sleepTimer = window.setTimeout(sleep, 4000);
}
function sleep(force = false): void {
  window.clearTimeout(sleepTimer);
  const busy = panel.matches(':hover') || panel.contains(document.activeElement);
  if (busy && !force) {
    sleepTimer = window.setTimeout(sleep, 2000);
    return;
  }
  if (force && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.body.classList.remove('awake');
}
window.addEventListener('pointermove', wake);
window.addEventListener('pointerdown', wake);

window.addEventListener('keydown', (e) => {
  const target = e.target;
  // Anything focused inside the panel keeps its normal keyboard behaviour.
  if (target instanceof HTMLElement && panel.contains(target)) {
    const typing = target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'number');
    if (typing && (e.key === 'Enter' || e.key === 'Escape')) target.blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  switch (e.key) {
    case ' ':
    case 'Enter':
      e.preventDefault();
      if (!e.repeat) primaryAction();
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
      break;
    case 'b':
    case 'B':
      if (boardOpen) closeBoard();
      else openBoard();
      break;
    case 'h':
    case 'H':
      keepHidden = !keepHidden;
      if (keepHidden) sleep(true);
      else wake();
      break;
    default:
      // 1 to 9 pick the prize the next draw is for.
      if (/^[1-9]$/.test(e.key)) {
        const prize = state.prizes[Number(e.key) - 1];
        if (prize) selectPrize(prize.id);
      }
  }
});

window.addEventListener('resize', () => field?.setPixelRatio(stage.pixelRatio));

// ---------- Start ----------

async function boot(): Promise<void> {
  minInput.value = String(state.min);
  maxInput.value = String(state.max);
  repeatsInput.checked = state.allowRepeats;
  numbersInput.checked = state.showNumbers;
  historyToggle.checked = state.showHistory;

  // The star labels are painted with the display face, so wait for it.
  try {
    await document.fonts.load('600 34px "Unbounded Variable"');
  } catch {
    // Labels fall back to the system face.
  }

  buildField();
  refresh();
  wake();

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // An automatic quick draw moves on by itself after a short hold on each winner.
    if (autoIn > 0 && !paused && midRun()) {
      autoIn -= dt;
      if (autoIn <= 0) drawNext(run!);
    }
    show.update(dt);
    stage.render(dt, show.clock);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) {
    Object.assign(window, {
      __lottery: {
        show,
        stage,
        state,
        get field() {
          return field;
        },
      },
    });
  }
}

void boot();
