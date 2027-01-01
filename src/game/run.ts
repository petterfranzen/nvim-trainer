import type { ActionResult, Engine } from './engine.ts';
import type { CommandId } from './types.ts';

/** The engine call each command key is wired to (`ff` opens the finder instead). */
const ENGINE_ACTIONS: Partial<Record<CommandId, (engine: Engine) => ActionResult>> = {
  h: (e) => e.step(-1, 0),
  j: (e) => e.step(0, 1),
  k: (e) => e.step(0, -1),
  l: (e) => e.step(1, 0),
  w: (e) => e.wordForward(),
  b: (e) => e.wordBack(),
  e: (e) => e.wordEnd(),
  '0': (e) => e.lineStart(),
  $: (e) => e.lineEnd(),
  gg: (e) => e.top(),
  G: (e) => e.bottom(),
  dd: (e) => e.destroy(),
  yy: (e) => e.yank(),
  p: (e) => e.put(),
};

/** Commands a count prefix repeats; every other command runs once. */
export const REPEATABLE = new Set<CommandId>(['h', 'j', 'k', 'l', 'w', 'b', 'e']);
export const MAX_REPEATS = 50;
/** A count is always at least one and never more than the repeat ceiling. */
export const clampCount = (n: number) => Math.max(1, Math.min(n, MAX_REPEATS));
/** Results that end a counted repeat early. */
const STOPS_REPEAT = new Set<ActionResult['kind']>(['zapped', 'won', 'blocked']);

/** Runs a command (repeated for a count where that applies) and returns the last result. */
export function runCommand(engine: Engine, id: CommandId, count: number, target?: string): ActionResult {
  // The finds and their repeats carry their count into the engine directly:
  // for a find it is "the Nth occurrence" (2fx is the second x), for ; and ,
  // "repeat N more times" - neither is a plain re-run of the last result like hjkl are.
  const n = clampCount(count);
  if (id === 'f' || id === 't') return engine.find(target ?? '', id === 't', n);
  if (id === 'F' || id === 'T') return engine.find(target ?? '', id === 'T', n, -1);
  if (id === ';' || id === ',') return engine.repeatFind(n, id === ',');
  let last: ActionResult = { kind: 'noop' };
  const run = ENGINE_ACTIONS[id];
  if (!run) return last;
  const times = REPEATABLE.has(id) ? n : 1;
  for (let i = 0; i < times; i++) {
    last = run(engine);
    if (STOPS_REPEAT.has(last.kind)) break;
  }
  return last;
}
