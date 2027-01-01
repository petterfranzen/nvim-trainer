/**
 * The on-screen keys act when a finger lands, so the page can change before it
 * lifts. The browser then clicks whatever has appeared under the finger. Such
 * a click was never meant: only one that ends where it began gets through.
 */
export function ignoreStrayClicks() {
  let pressed: Node | null = null;
  const check = (e: MouseEvent) => {
    // A click without a press comes from a keyboard or a screen reader.
    if (pressed && e.detail !== 0 && !(e.target as Node).contains(pressed)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    if (e.type === 'click') pressed = null;
  };
  document.addEventListener('pointerdown', (e) => (pressed = e.target as Node), true);
  document.addEventListener('pointercancel', () => (pressed = null), true);
  document.addEventListener('mousedown', check, true); // it would move the focus
  document.addEventListener('click', check, true);
}
