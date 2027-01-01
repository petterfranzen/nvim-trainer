/**
 * Swaps a button that erases something for a question with its answers.
 * Nothing is erased without a second, separate answer.
 */
export function askFirst(button: HTMLButtonElement, question: HTMLElement, keep: HTMLButtonElement) {
  const ask = (asking: boolean) => {
    button.hidden = asking;
    question.hidden = !asking;
    (asking ? keep : button).focus();
  };
  button.addEventListener('click', () => ask(true));
  keep.addEventListener('click', () => ask(false));
  // The second click of a double click lands beside the answers: keep the focus.
  question.addEventListener('mousedown', (e) => {
    if (e.target === question) e.preventDefault();
  });
  question.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ask(false);
  });
}
