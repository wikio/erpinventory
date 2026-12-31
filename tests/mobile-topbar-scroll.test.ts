import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

describe('mobile pinned topbar (brand stays, actions masked when scrolling stops)', () => {
  it('keeps the topbar sticky via explicit CSS (not only Tailwind classes)', () => {
    const css = read('css/styles.css');
    expect(css).toContain('.sari-topbar{position:sticky;top:0}');
  });

  it('masks only the actions row in condensed state, brand row remains', () => {
    const css = read('css/styles.css');
    expect(css).toContain('.sari-topbar.topbar-condensed .topbar-actions{display:none!important}');
    expect(css).toContain('.sari-topbar.topbar-condensed{row-gap:0}');
  });

  it('condenses on scroll-stop away from the top and restores at the initial position', () => {
    const app = read('js/app.js');
    expect(app).toContain('topbar-condensed');
    expect(app).toContain("addEventListener('scroll'");
    expect(app).toContain('(window.scrollY||0)>140');
    expect(app).toContain('y<50');
    expect(app).toContain('this.closeTopbarOverflow?.()');
    expect(app).toContain('closeProfileMenu?.()');
  });

  it('clears the condensed state outside the mobile form factor', () => {
    const app = read('js/app.js');
    expect(app).toContain("form!=='mobile')topbar.classList.remove('topbar-condensed')");
    expect(app).toContain("window.innerWidth>640");
  });
});
