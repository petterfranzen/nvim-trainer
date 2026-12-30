import { LEVELS } from './game/levels.ts';
import { escapeHtml } from './game/escape.ts';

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

  // The cheat strip is a <pre> block, so its `<space>ff` leader must be
  // written as escaped text - a raw `<space>` is parsed as an unknown tag
  // and the browser swallows it, showing a bare `ff` (finding #1).
  return `
    <div class="title-screen">
      <pre class="ascii-art">:wq  hjkl  0 \$  gg G  dd  yy p  f t ; F T ,  &lt;space&gt;ff</pre>
      <h1>VIM QUEST</h1>
      <p class="subtitle">Learn real Vim motions by escaping an ASCII dungeon.</p>
      ${
        hasProgress
          ? `<div class="level-select">${levelButtons}</div>
             <button class="btn secondary" id="restart-btn">Start Over</button>`
          : `<div><button class="btn" id="start-btn" autofocus>Start Game</button></div>`
      }
      <p class="touch-note">No keyboard? You get the keys on the screen, so go ahead and play.
        Vim itself lives on a real keyboard: come back with one to make it stick.</p>
      <p class="title-progress">${
        hasProgress
          ? `Progress: ${progress.completed.length}/${LEVELS.length} levels complete`
          : `${LEVELS.length} levels - no keyboard shortcuts skipped, only the real thing.`
      }</p>
      <div class="command-preview">
        Move with <kbd>h</kbd> <kbd>j</kbd> <kbd>k</kbd> <kbd>l</kbd> - not the arrow keys.
        New commands unlock one level at a time: word jumps (<kbd>w</kbd> <kbd>b</kbd> <kbd>e</kbd>),
        line jumps (<kbd>0</kbd> <kbd>$</kbd>), file jumps (<kbd>gg</kbd> <kbd>G</kbd>),
        two actions (<kbd>dd</kbd>, <kbd>yy</kbd>/<kbd>p</kbd>), character finds
        (<kbd>f</kbd> <kbd>t</kbd> <kbd>;</kbd>, and <kbd>F</kbd> <kbd>T</kbd> <kbd>,</kbd> to look back), and a fuzzy file finder
        (<kbd>&lt;space&gt;ff</kbd>). Further in, permanent upgrades change what those
        same commands can do - once earned, revisit any earlier level to reach what
        was out of range the first time.
      </div>
    </div>
  `;
}
