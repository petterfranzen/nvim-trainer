import { readFileSync } from 'node:fs';
import { loadEnv } from 'vite';
import { describe, expect, it } from 'vitest';

const site = loadEnv('production', process.cwd()).VITE_SITE;

describe('the address of the game', () => {
  it('is a full https address without a slash at the end', () => {
    expect(new URL(site).href).toBe(site);
    expect(site).toMatch(/^https:.*[^/]$/);
  });

  it('is the one the README links to', () => {
    expect(readFileSync('README.md', 'utf8')).toContain(`**Play it: <${site}/>**`);
  });
});
