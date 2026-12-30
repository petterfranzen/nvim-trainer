import './style.css';
import { GameController, getInitialLevel } from './game/controller.ts';
import { getProgress, resetProgress } from './game/storage.ts';
import { followInputDevice, listenToKeypad } from './game/keypad.ts';
import { titleScreenHtml } from './title.ts';
import { ignoreStrayClicks } from './stray-clicks.ts';

const app = document.querySelector<HTMLDivElement>('#app')!;
let controller: GameController | null = null;

/** How long the start page ignores presses meant for the screen before it. */
const SETTLE_MS = 500;

function showTitle() {
  const fromGame = controller !== null;
  if (controller) {
    controller.destroy();
    controller = null;
  }
  app.innerHTML = titleScreenHtml(getProgress());

  // Open the title with the main button focused (Start, or the continue
  // level when there is saved progress): titleScreenHtml marks it
  // `autofocus`, so Enter starts the game without a Tab first.
  const page = app.querySelector<HTMLElement>('.title-screen')!;
  const main = page.querySelector<HTMLButtonElement>('[autofocus]');
  main?.focus();
  if (fromGame) {
    // The focus has scrolled the page to its place. Only the focus itself waits:
    // a page that moved later would put another level under the finger.
    main?.blur();
    page.inert = true;
    setTimeout(() => {
      page.inert = false;
      main?.focus({ preventScroll: true });
    }, SETTLE_MS);
  }
  // A key still held down from the game must not press the button either.
  page.addEventListener('keydown', (e) => {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
  });

  app.querySelector('#start-btn')?.addEventListener('click', () => {
    startGame(getInitialLevel());
  });
  listenToStartOver();
  app.querySelectorAll<HTMLButtonElement>('.level-btn').forEach((btn) => {
    btn.addEventListener('click', () => startGame(Number(btn.dataset.level)));
  });
}

/** Start Over asks first; nothing is erased without a second, separate answer. */
function listenToStartOver() {
  const start = app.querySelector<HTMLButtonElement>('#restart-btn');
  if (!start) return;
  const question = app.querySelector<HTMLElement>('#restart-ask')!;
  const keep = app.querySelector<HTMLButtonElement>('#restart-keep')!;
  const ask = (asking: boolean) => {
    start.hidden = asking;
    question.hidden = !asking;
    (asking ? keep : start).focus();
  };
  start.addEventListener('click', () => ask(true));
  keep.addEventListener('click', () => ask(false));
  // The second click of a double click lands beside the answers: keep the focus.
  question.addEventListener('mousedown', (e) => {
    if (e.target === question) e.preventDefault();
  });
  question.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ask(false);
  });
  app.querySelector('#restart-erase')!.addEventListener('click', () => {
    resetProgress();
    startGame(0);
  });
}

function startGame(levelIndex: number) {
  app.innerHTML = `
    <div class="game-screen">
      <div id="game-root"></div>
    </div>
  `;
  const gameRoot = app.querySelector<HTMLDivElement>('#game-root')!;
  controller = new GameController(gameRoot);
  controller.onGameComplete = () => showTitle();
  gameRoot.querySelector('#levels-btn')!.addEventListener('click', () => showTitle());
  listenToKeypad(gameRoot.querySelector<HTMLElement>('#keypad')!);
  controller.start(levelIndex);
}

ignoreStrayClicks();
followInputDevice();
showTitle();
