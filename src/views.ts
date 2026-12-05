import { L } from './i18n';
import { type Prize, type State, toCsv } from './store';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * The list in the corner of the stage: every prize and the numbers that have
 * won it. A prize with winners can be clicked to show them large.
 */
export function renderHistory(root: HTMLElement, state: State, onPick: (prize: Prize) => void): void {
  const any = state.prizes.some((p) => p.winners.length > 0);
  root.hidden = !state.showHistory || !any;
  if (root.hidden) {
    root.replaceChildren();
    return;
  }
  root.replaceChildren(
    ...state.prizes.map((p) => {
      const section = el('section');
      if (p.winners.length) {
        // An invisible button over the whole block keeps the heading and list valid HTML.
        const cover = el('button', 'cover');
        cover.type = 'button';
        cover.setAttribute('aria-label', L.showLarge(p.name));
        cover.addEventListener('click', () => onPick(p));
        section.append(cover);
      }
      const head = el('h3', '', p.name);
      head.append(el('span', '', `${p.winners.length} / ${p.count}`));
      section.append(head);
      if (p.winners.length) {
        const list = el('ol');
        for (const w of p.winners) list.append(el('li', '', String(w.n)));
        section.append(list);
      } else {
        section.append(el('p', '', L.notDrawnYet));
      }
      return section;
    }),
  );
}

/** Every winner of one prize, as large as the screen allows, smallest number first. */
export function renderBoard(
  title: HTMLElement,
  grid: HTMLElement,
  note: HTMLElement,
  prize: Prize,
): void {
  const numbers = prize.winners.map((w) => w.n).sort((a, b) => a - b);
  const count = numbers.length;
  // A wide grid suits a wide screen: 30 winners become 8 across, 4 down.
  const cols = Math.min(count, Math.ceil(Math.sqrt(count * 1.8)));
  const rows = Math.ceil(count / cols);
  const digits = Math.max(...numbers.map((n) => String(n).length));
  grid.style.setProperty('--cols', String(cols));
  grid.style.setProperty('--rows', String(rows));
  grid.style.setProperty('--digits', String(digits));
  grid.replaceChildren(...numbers.map((n) => el('li', '', String(n))));
  title.textContent = prize.name;
  const left = prize.count - count;
  note.textContent = left > 0 ? L.boardNote(count, prize.count) : '';
  note.hidden = left <= 0;
}

/** Hand the host a spreadsheet of all results. */
export function downloadCsv(state: State): void {
  // The leading mark makes Excel read accented and non-Latin prize names correctly.
  const blob = new Blob(['﻿', toCsv(state)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  const link = el('a');
  link.href = url;
  link.download = `lottery-results-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
