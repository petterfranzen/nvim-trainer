import './style.css';
import { GameController, getInitialLevel } from './game/controller.ts';
import { getProgress, resetProgress } from './game/storage.ts';
import { followInputDevice, listenToKeypad } from './game/keypad.ts';
import { titleScreenHtml } from './title.ts';

const app = document.querySelector<HTMLDivElement>('#app')!;
let controller: GameController | null = null;

function showTitle() {
  if (controller) {
    controller.destroy();
    controller = null;
  }
  app.innerHTML = titleScreenHtml(getProgress());

  // Open the title with the main button focused (Start, or the continue
  // level when there is saved progress): titleScreenHtml marks it
  // `autofocus`, so Enter starts the game without a Tab first.
  app.querySelector<HTMLButtonElement>('[autofocus]')?.focus();

  app.querySelector('#start-btn')?.addEventListener('click', () => {
    startGame(getInitialLevel());
  });
  app.querySelector('#restart-btn')?.addEventListener('click', () => {
    resetProgress();
    startGame(0);
  });
  app.querySelectorAll<HTMLButtonElement>('.level-btn').forEach((btn) => {
    btn.addEventListener('click', () => startGame(Number(btn.dataset.level)));
  });
}

function startGame(levelIndex: number) {
  app.innerHTML = `
    <div class="game-screen">
      <div id="game-root"></div>
      <footer class="hint-footer">Esc cancels a half-typed command, just like in Vim.</footer>
    </div>
  `;
  const gameRoot = app.querySelector<HTMLDivElement>('#game-root')!;
  controller = new GameController(gameRoot);
  controller.onGameComplete = () => showTitle();
  listenToKeypad(gameRoot.querySelector<HTMLElement>('#keypad')!);
  controller.start(levelIndex);
}

followInputDevice();
showTitle();
