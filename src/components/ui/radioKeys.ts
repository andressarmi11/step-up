import type { KeyboardEvent } from 'react';

/**
 * Arrow keys for a role="radiogroup" made of buttons (audit 2026-12-09,
 * FE-9): one Tab stop (the chosen radio has tabIndex 0, the rest -1) and
 * ↑/↓/←/→ move to the next one and pick it. A radio marked data-picker
 * (the phone's calendar, "Otro día…") only takes the focus: Enter opens it.
 */
export function onRadioKeys(e: KeyboardEvent<HTMLElement>): void {
  const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';
  if (!forward && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft') return;
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const next = radios[(at + (forward ? 1 : -1) + radios.length) % radios.length]!;
  next.focus();
  if (next.dataset.picker === undefined) next.click();
}

/** Opens the date input inside a data-picker radio with Enter or Space. */
export function onPickerKeys(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  const input = e.currentTarget.querySelector<HTMLInputElement>('input[type="date"]');
  try { input?.showPicker(); } catch { input?.focus(); }
}
