import { askFirst } from '../ask-first.ts';
import '../style.css';
import './maze.css';
import { followInputDevice, KEYS_NOTE, listenToKeypad } from '../game/keypad.ts';
import { ignoreStrayClicks } from '../stray-clicks.ts';
import { TITLE_ART } from '../title.ts';
import { escapeHtml } from '../game/escape.ts';
import { fromLevels, Maze, newSave, readSave, type MazeSave } from './maze.ts';
import { AREAS, areaAt } from './world.ts';
import { MazeView } from './view.ts';

const STORED = 'nvim-trainer-maze:save';
/** The progress through the 19 levels. Only ever read here: levels.html goes on with it. */
const LEVELS = 'nvim-trainer:progress';

const app = document.querySelector<HTMLDivElement>('#app')!;

/** Where to go on, and whether that is where the levels left you. */
function load(): { save: MazeSave; isFromLevels: boolean } | null {
  try {
    const own = readSave(localStorage.getItem(STORED));
    const save = own ?? fromLevels(localStorage.getItem(LEVELS));
    return save && { save, isFromLevels: !own };
  } catch {
    return null;
  }
}

/** The maze has been played on in another tab, so what this one remembers is old. */
let isOld = false;
const catchUp = () => isOld && location.reload();
addEventListener('storage', ({ key }) => (isOld ||= key === STORED || key === null));
addEventListener('focus', catchUp);
document.addEventListener('visibilitychange', () => !document.hidden && catchUp());

function store(save: MazeSave) {
  if (isOld) return void catchUp(); // never over what the other tab has found
  try {
    localStorage.setItem(STORED, JSON.stringify(save));
  } catch {
    // No storage (private mode): the maze works, it just is not remembered.
  }
}

function showTitle() {
  const { save, isFromLevels } = load() ?? {};
  app.innerHTML = `
    <div class="title-screen">
      <h1><span class="visually-hidden">VIM QUEST</span><pre class="title-art" aria-hidden="true">${TITLE_ART}</pre></h1>
      <div class="title-run" aria-hidden="true"><i></i><b>@</b><em>&gt;</em></div>
      <p class="subtitle">One dark maze. Every Vim motion you find opens more of it.</p>
      <button class="btn" id="enter">${save ? 'Continue' : 'Enter the maze'}</button>
      ${
        save
          ? `<p class="title-progress">${isFromLevels ? 'The levels are one maze now. What you learnt in them takes you to' : 'You are in'} ${escapeHtml(AREAS[areaAt(save.at)].name)}.</p>`
          : `<p class="touch-note">No keyboard? Play with keys on the screen.</p>
      <p class="keys-note">${KEYS_NOTE}</p>`
      }
      <a class="title-link" href="/levels.html">Play the 19 levels instead</a>
      ${
        save
          ? `<button class="btn secondary" id="restart">Start over</button>
      <div class="restart-ask" id="ask" role="group" aria-labelledby="ask-text" hidden>
        <p id="ask-text">Forget everything you have found and wake up in the Cell?</p>
        <button class="btn" id="keep">Keep it</button>
        <button class="btn secondary" id="forget">Forget it</button>
      </div>`
          : ''
      }
    </div>`;
  const button = (id: string) => app.querySelector<HTMLButtonElement>(`#${id}`)!;
  button('enter').addEventListener('click', () => enter(save ?? newSave()));
  button('enter').focus();
  if (!save) return;
  askFirst(button('restart'), app.querySelector<HTMLElement>('#ask')!, button('keep'));
  button('forget').addEventListener('click', () => enter(newSave()));
}

function enter(save: MazeSave) {
  app.innerHTML = '<main id="maze-root"></main>';
  const root = app.querySelector<HTMLElement>('#maze-root')!;
  store(save); // starting over counts from here, not from the first move
  const view = new MazeView(root, new Maze(save), store);
  listenToKeypad(root.querySelector<HTMLElement>('#keypad')!);
  view.open();
}

ignoreStrayClicks();
followInputDevice();
showTitle();
