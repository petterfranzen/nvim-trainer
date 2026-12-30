import '../style.css';
import './maze.css';
import { followInputDevice, listenToKeypad } from '../game/keypad.ts';
import { ignoreStrayClicks } from '../stray-clicks.ts';
import { TITLE_ART } from '../title.ts';
import { escapeHtml } from '../game/escape.ts';
import { Maze, newSave, readSave, type MazeSave } from './maze.ts';
import { AREAS, areaAt } from './world.ts';
import { MazeView } from './view.ts';

/** The trial keeps to itself: the levels' progress has another name. */
const STORED = 'nvim-trainer-maze:save';

const app = document.querySelector<HTMLDivElement>('#app')!;

function load(): MazeSave | null {
  try {
    return readSave(localStorage.getItem(STORED));
  } catch {
    return null;
  }
}

function store(save: MazeSave) {
  try {
    localStorage.setItem(STORED, JSON.stringify(save));
  } catch {
    // No storage (private mode): the maze works, it just is not remembered.
  }
}

function showTitle() {
  const save = load();
  app.innerHTML = `
    <div class="title-screen">
      <h1><span class="visually-hidden">VIM QUEST</span><pre class="title-art" aria-hidden="true">${TITLE_ART}</pre></h1>
      <div class="title-run" aria-hidden="true"><i></i><b>@</b><em>&gt;</em></div>
      <p class="subtitle">One dark maze. Every Vim motion you find opens more of it.</p>
      <button class="btn" id="enter">${save ? 'Continue' : 'Enter the maze'}</button>
      ${
        save
          ? `<p class="title-progress">You are in ${escapeHtml(AREAS[areaAt(save.at)].name)}.</p>
      <button class="btn secondary" id="restart">Start over</button>
      <div class="restart-ask" id="ask" role="group" aria-labelledby="ask-text" hidden>
        <p id="ask-text">Forget everything you have found and wake up in the Cell?</p>
        <button class="btn" id="keep">Keep it</button>
        <button class="btn secondary" id="forget">Forget it</button>
      </div>`
          : '<p class="touch-note">No keyboard? Play with keys on the screen.</p>'
      }
    </div>`;
  const button = (id: string) => app.querySelector<HTMLButtonElement>(`#${id}`)!;
  button('enter').addEventListener('click', () => enter(save ?? newSave()));
  button('enter').focus();
  if (!save) return;
  const ask = (asking: boolean) => {
    button('restart').hidden = asking;
    app.querySelector<HTMLElement>('#ask')!.hidden = !asking;
    button(asking ? 'keep' : 'restart').focus();
  };
  button('restart').addEventListener('click', () => ask(true));
  button('keep').addEventListener('click', () => ask(false));
  button('forget').addEventListener('click', () => enter(newSave()));
}

function enter(save: MazeSave) {
  app.innerHTML = '<main id="maze-root"></main>';
  const root = app.querySelector<HTMLElement>('#maze-root')!;
  const view = new MazeView(root, new Maze(save), store);
  listenToKeypad(root.querySelector<HTMLElement>('#keypad')!);
  view.open();
}

ignoreStrayClicks();
followInputDevice();
showTitle();
