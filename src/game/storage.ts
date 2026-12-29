import { LEVELS } from './levels.ts';

const KEY = 'nvim-trainer:progress';

interface Progress {
  /** Highest level index (0-based) the player has unlocked/reached. */
  highestUnlocked: number;
  /** Level indices completed at least once. */
  completed: number[];
}

function isLevelIndex(n: unknown): n is number {
  return Number.isInteger(n) && (n as number) >= 0 && (n as number) < LEVELS.length;
}

/** Saved progress is untrusted: a bad or stale index would leave the title screen blank. */
function clampLevel(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 0), LEVELS.length - 1) : 0;
}

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { highestUnlocked: 0, completed: [] };
    const parsed = JSON.parse(raw);
    let highestUnlocked = clampLevel(parsed.highestUnlocked);
    const completed = Array.isArray(parsed.completed) ? parsed.completed.filter(isLevelIndex) : [];
    // A save written while the highest level was the last one could not go
    // any higher, so finishing it never unlocked the level that came after
    // - which did not exist yet. Now it does, and finishing that level is
    // exactly what should have unlocked it, so unlock it on load. Only when
    // that level really is completed: a player who stopped one short keeps
    // the progress they had.
    if (completed.includes(highestUnlocked) && highestUnlocked + 1 < LEVELS.length) {
      highestUnlocked += 1;
    }
    return { highestUnlocked, completed };
  } catch {
    return { highestUnlocked: 0, completed: [] };
  }
}

function save(progress: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // localStorage unavailable (private mode, etc.) - progress just won't persist.
  }
}

export function getProgress(): Progress {
  return load();
}

export function markCompleted(levelIndex: number, totalLevels: number) {
  const progress = load();
  if (!progress.completed.includes(levelIndex)) progress.completed.push(levelIndex);
  progress.highestUnlocked = Math.min(Math.max(progress.highestUnlocked, levelIndex + 1), totalLevels - 1);
  save(progress);
}

export function resetProgress() {
  save({ highestUnlocked: 0, completed: [] });
}
