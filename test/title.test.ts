import { describe, it, expect } from 'vitest';

import { titleScreenHtml } from '../src/title.ts';
import { LEVELS } from '../src/game/levels.ts';

const fresh = { highestUnlocked: 0, completed: [] };
const saved = { highestUnlocked: 2, completed: [0, 1] };

describe('title screen markup', () => {
  it('renders the <space>ff leader as escaped text, not a swallowed tag', () => {
    const html = titleScreenHtml(fresh);
    expect(html).toContain('&lt;space&gt;ff');
    // A raw `<space>` inside the ascii-art <pre> would be parsed as an
    // unknown element and paint nothing, dropping the leader.
    expect(html).not.toContain('<space>ff');
  });

  it('autofocuses Start when there is no saved progress', () => {
    const html = titleScreenHtml(fresh);
    expect(html).toContain('<button class="btn" id="start-btn" autofocus>');
    expect((html.match(/autofocus/g) ?? []).length).toBe(1);
  });

  it('autofocuses the continue level when there is saved progress', () => {
    const html = titleScreenHtml(saved);
    // highestUnlocked = 2 is the "continue" point; exactly one button
    // takes focus, and it is that one.
    expect(html).toContain(`data-level="${saved.highestUnlocked}" autofocus`);
    expect((html.match(/autofocus/g) ?? []).length).toBe(1);
  });

  it('lists every unlocked level when there is saved progress', () => {
    const html = titleScreenHtml(saved);
    expect((html.match(/class="btn level-btn/g) ?? []).length).toBe(saved.highestUnlocked + 1);
  });

  it('never leaves the title without a focused action', () => {
    for (const p of [fresh, saved, { highestUnlocked: LEVELS.length - 1, completed: [0] }]) {
      expect(titleScreenHtml(p)).toContain('autofocus');
    }
  });
});
