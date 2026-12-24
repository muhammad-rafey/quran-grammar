import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { clickedBeside, openModal } from './modal';

interface Props {
  readonly shown: boolean;
  /** The reader closes it. */
  readonly onClose: () => void;
  /** It has closed, for whatever reason. */
  readonly onClosed: () => void;
  readonly children: ReactNode;
}

/**
 * Where there is no room beside the text, the word opens in a sheet over it. This is a component of
 * its own, before the topic in the page: after Back from a quiz both open in the same step, this one
 * first, and what opens last lies on top.
 */
export function WordSheet({ shown, onClose, onClosed, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const latest = useRef({ onClose, onClosed });
  latest.current = { onClose, onClosed };
  // A layout effect: no event can come between "open" in the state and the dialog being open.
  useLayoutEffect(() => {
    if (!shown) return;
    const element = dialog.current!;
    // The browser does not always ask before it closes a dialog (a second Back on Android). The
    // event comes late: by then the sheet can be open again for another word.
    const closed = () => {
      if (!element.open) latest.current.onClose();
    };
    const close = openModal(element);
    element.addEventListener('close', closed);
    return () => {
      element.removeEventListener('close', closed);
      close();
      latest.current.onClosed();
    };
  }, [shown]);
  return (
    <dialog
      ref={dialog}
      className="word-sheet"
      dir="rtl"
      lang="ur"
      aria-labelledby="detail-title"
      onCancel={(event) => {
        if (!event.cancelable) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (clickedBeside(event)) onClose();
      }}
    >
      <div className="sheet-content">{children}</div>
    </dialog>
  );
}
