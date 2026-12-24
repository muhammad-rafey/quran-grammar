import { X } from 'lucide-react';
import { getUiStrings, type UiLanguage } from '@quran-grammar/core';
import { SheetHead } from './modal';

/** Typing on a touch screen opens the keyboard over the list, so only fine pointers autofocus. */
export function prefersSearchFocus() {
  return typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches;
}

/** Title and close button of both pickers, which are sheets on phones. */
export function PickerHeader({
  titleId,
  title,
  language,
  onClose,
}: {
  titleId: string;
  title: string;
  language: UiLanguage;
  onClose: () => void;
}) {
  const { close } = getUiStrings(language);
  return (
    <SheetHead onClose={onClose}>
      <header className="picker-header">
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          className="round-button"
          aria-label={close}
          title={close}
          onClick={onClose}
        >
          <X size={22} aria-hidden="true" />
        </button>
      </header>
    </SheetHead>
  );
}
