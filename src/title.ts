import { LEVELS } from './game/levels.ts';
import { escapeHtml } from './game/escape.ts';
import { KEYS_NOTE } from './game/keypad.ts';

/** The title, carved in the same # as the dungeon's walls. */
export const TITLE_ART = [
  '#...# ### #...#',
  '#...# .#. ##.##',
  '#...# .#. #.#.#',
  '.#.#. .#. #...#',
  '..#.. ### #...#',
  '',
  '.###. #...# ##### .#### #####',
  '#...# #...# #.... #.... ..#..',
  '#.#.# #...# ####. .###. ..#..',
  '#..#. #...# #.... ....# ..#..',
  '.##.# .###. ##### ####. ..#..',
]
  .join('\n')
  .replaceAll('.', ' ')
  .replaceAll(/#+/g, '<b>$&</b>');

/** The subset of saved progress the title screen renders. */
export interface TitleProgress {
  /** Highest level index (0-based) the player has unlocked/reached. */
  highestUnlocked: number;
  /** Level indices completed at least once. */
  completed: number[];
}

/**
 * The title screen markup. Pure, so it can be unit-tested without a DOM
 * (see test/title.test.ts).
 *
 * The primary action carries the `autofocus` attribute: `main.ts` focuses
 * `[autofocus]` once the markup is in the document, so the title opens with
 * the game's main button focused and Enter starts the game - no Tab needed
 * (Tachikoma's visitor finding #4, task #623).
 */
export function titleScreenHtml(progress: TitleProgress): string {
  const hasProgress = progress.completed.length > 0;

  // Every level from 0 up to highestUnlocked (inclusive) is replayable,
  // not just the furthest one - this is what actually makes the
  // metroidvania abilities matter: an earlier level's secret, sealed
  // behind a chasm/phase-wall you didn't have the first time through,
  // is only reachable by picking it again from here once you do (see
  // GameController.recomputeUnlocked, which computes unlocked
  // commands/abilities from this same highestUnlocked ceiling rather
  // than "whichever level happens to be loaded").
  //
  // With saved progress the furthest unlocked level is the natural
  // "continue" point (what the old single Continue button started), so
  // that button is the one that takes focus.
  const levelButtons = hasProgress
    ? Array.from({ length: progress.highestUnlocked + 1 }, (_, i) => {
        const done = progress.completed.includes(i);
        const mark = done
          ? '<span aria-hidden="true">&#10003;</span><span class="visually-hidden">(completed)</span>'
          : '';
        const autofocus = i === progress.highestUnlocked ? ' autofocus' : '';
        return `<button class="btn level-btn${done ? ' done' : ''}" data-level="${i}"${autofocus}>
          ${mark} ${i + 1}. ${escapeHtml(LEVELS[i].title)}
        </button>`;
      }).join('')
    : '';

  // `<space>ff` must be written as escaped text - a raw `<space>` is parsed as
  // an unknown tag and the browser swallows it, showing a bare `ff` (finding #1).
  return `
    <div class="title-screen">
      <h1><span class="visually-hidden">VIM QUEST</span><pre class="title-art" aria-hidden="true">${TITLE_ART}</pre></h1>
      <div class="title-run" aria-hidden="true"><i></i><b>@</b><em>&gt;</em></div>
      <p class="subtitle">Learn Vim's motions by escaping an ASCII dungeon.</p>
      ${
        hasProgress
          ? `<div class="level-select">${levelButtons}</div>`
          : `<button class="btn" id="start-btn" autofocus>Start Game</button>`
      }
      <p class="touch-note">No keyboard? Play with keys on the screen.
        Vim itself lives on a real one, so come back with it.</p>
      <p class="keys-note">${KEYS_NOTE}</p>
      <p class="title-progress">${
        hasProgress
          ? `Progress: ${progress.completed.length}/${LEVELS.length} levels complete`
          : `${LEVELS.length} levels, from <kbd>h</kbd> <kbd>j</kbd> <kbd>k</kbd> <kbd>l</kbd> to <kbd>&lt;space&gt;ff</kbd>.`
      }</p>
      <a class="title-link" href="./">Play it as one maze</a>
      ${
        hasProgress
          ? `<button class="btn secondary" id="restart-btn">Start Over</button>
      <div class="restart-ask" id="restart-ask" role="group" aria-labelledby="restart-text" hidden>
        <p id="restart-text">Erase your progress and start from level 1?</p>
        <button class="btn" id="restart-keep">Keep my progress</button>
        <button class="btn secondary" id="restart-erase">Erase it</button>
      </div>`
          : ''
      }
    </div>
  `;
}
