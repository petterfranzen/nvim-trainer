/**
 * Notes on `frame` (as data-more="up right", for style.css to show) in which
 * directions `scroller` has more to see.
 */
export function noteOverflow(frame: HTMLElement, scroller: HTMLElement) {
  const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = scroller;
  const more = [
    scrollTop > 2 && 'up',
    scrollTop + clientHeight < scrollHeight - 2 && 'down',
    scrollLeft > 2 && 'left',
    scrollLeft + clientWidth < scrollWidth - 2 && 'right',
  ]
    .filter(Boolean)
    .join(' ');
  if (frame.dataset.more !== more) frame.dataset.more = more;
}
