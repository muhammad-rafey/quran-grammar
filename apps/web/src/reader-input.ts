let actions = 0;
let keys = false;
let touch = false;
/** The last click, and the last one that has changed what is on screen. */
let clicked: MouseEvent | null = null;
let changing: MouseEvent | null = null;

/**
 * Counts what the reader does: whatever moves the page by itself ends when they act. Moving the
 * divider beside the text is not counted, as the text keeps its place meanwhile.
 */
export const readerActions = () => actions;

/** Whether the last of them was a key. */
export const usesKeys = () => keys;

/**
 * To call when a screen or a dialog opens or closes: what lies now where the reader has just tapped
 * is not what a double tap was meant for.
 */
export const ignoreSecondTap = () => {
  changing = clicked;
};

window.addEventListener(
  'click',
  (event) => {
    // Browsers count the clicks of a mouse, but not the taps of a finger. (A key counts as 0.)
    const second =
      changing !== null &&
      event.detail > (touch ? 0 : 1) &&
      event.timeStamp - changing.timeStamp < 500 &&
      Math.hypot(event.clientX - changing.clientX, event.clientY - changing.clientY) < 30;
    if (!second) {
      clicked = event;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  },
  { capture: true },
);

for (const type of ['pointerdown', 'wheel', 'keydown'] as const)
  window.addEventListener(
    type,
    (event) => {
      const { target } = event;
      if (!(target instanceof Element && target.closest('.split-handle'))) actions += 1;
      keys = event.type === 'keydown';
      // For the focus rings (styles.css): those who tap or click see none. Browsers do not agree on
      // that where the page moves the focus: Safari would leave a ring at what a tap has closed.
      if (event instanceof PointerEvent) {
        document.documentElement.dataset.input = 'pointer';
        touch = event.pointerType === 'touch';
      } else if (
        event instanceof KeyboardEvent &&
        // Safari on a Mac goes to the buttons with Option and Tab.
        (event.key === 'Tab' || (!event.metaKey && !event.ctrlKey && !event.altKey))
      )
        document.documentElement.dataset.input = 'keys';
    },
    { capture: true, passive: true },
  );
