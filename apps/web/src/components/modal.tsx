import { useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ignoreSecondTap } from '../reader-input';

let openCount = 0;

/**
 * Opens a dialog over the page, which then does not scroll until the last dialog is closed. The
 * focus goes to the title: browsers would put it on the first button, "Close", and Safari shows a
 * ring there even after a tap. Returns what closes the dialog.
 */
export function openModal(dialog: HTMLDialogElement) {
  dialog.showModal();
  dialog.querySelector('h2')?.focus({ preventScroll: true });
  ignoreSecondTap();
  openCount += 1;
  document.body.style.overflow = 'hidden';
  return () => {
    dialog.close();
    ignoreSecondTap();
    openCount -= 1;
    if (openCount === 0) document.body.style.overflow = '';
  };
}

/** What scrolls: the text itself, or in a low window the whole sheet around it (styles.css). */
export function scrollerOf(text: HTMLElement, sheet: string) {
  const whole = getComputedStyle(text).overflowY === 'visible' && text.closest<HTMLElement>(sheet);
  return whole || text;
}

/** A click beside a dialog closes it. */
export const clickedBeside = (event: MouseEvent<HTMLDialogElement>) =>
  event.target === event.currentTarget;

/** Pulled down this far (px), a sheet closes. */
const closingPull = 90;

/**
 * The head of a sheet: its handle, and what stands below it. As in the phone apps it can be pulled
 * down, and far enough the sheet closes. Without the handle (styles.css) the dialog is no sheet.
 */
export function SheetHead({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const head = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLSpanElement>(null);
  const pull = useRef<{ pointer: number; from: number; by: number } | null>(null);
  const place = (sheet: HTMLElement, by: number, settling = false) => {
    sheet.style.transition = settling ? 'transform 0.2s' : 'none';
    sheet.style.transform = by > 0 ? `translateY(${by}px)` : '';
  };
  const release = (event: PointerEvent) => {
    const state = pull.current;
    const sheet = head.current?.closest('dialog');
    if (state?.pointer !== event.pointerId || !sheet) return;
    pull.current = null;
    if (event.type === 'pointerup' && state.by > closingPull) {
      // It stays where the finger has left it until it is closed. A picker has no head by then.
      sheet.addEventListener('close', () => place(sheet, 0), { once: true });
      onClose();
    } else place(sheet, 0, true);
  };
  return (
    <div
      ref={head}
      className="sheet-head"
      onPointerDown={(event) => {
        if (pull.current || !handle.current?.getClientRects().length) return;
        if ((event.target as Element).closest('button')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pull.current = { pointer: event.pointerId, from: event.clientY, by: 0 };
      }}
      onPointerMove={(event) => {
        if (pull.current?.pointer !== event.pointerId) return;
        pull.current.by = event.clientY - pull.current.from;
        const sheet = event.currentTarget.closest('dialog');
        if (sheet) place(sheet, pull.current.by);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span ref={handle} className="sheet-handle" aria-hidden="true" />
      {children}
    </div>
  );
}
