import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

describe('mobile topbar menus (overflow "..." and profile)', () => {
  it('portals both menus to <body> and positions them fixed, clamped to the viewport', () => {
    const app = read('js/app.js');
    expect(app).toContain('positionFixedMenu(menu,trigger)');
    expect(app).toContain("document.body.appendChild(menu)");
    expect(app).toContain('Math.max(8,left)');
    expect(app).toContain("menu.style.position='fixed'");
    expect(app).toContain("menu.style.bottom='auto'");
    const auth = read('js/auth.js');
    expect(auth).toContain('window.app.positionFixedMenu(menu,trigger)');
    expect(auth).toContain('menu&&menu.contains(event.target)');
  });

  it('overflow menu carries language switcher plus search, sync, themes, translation', () => {
    const html = read('index.html');
    const overflow = html.slice(html.indexOf('id="topbar-overflow-menu"'), html.indexOf('id="topbar-overflow-menu"') + 1800);
    expect(overflow).toContain('data-lang-btn="fr"');
    expect(overflow).toContain('data-lang-btn="ar"');
    expect(overflow).toContain('data-lang-btn="en"');
    expect(overflow).toContain('overflowSearch');
    expect(overflow).toContain('overflowThemes');
    expect(overflow).toContain('overflowSync');
    expect(overflow).toContain('overflowTranslation');
  });

  it('profile menu includes logout (the inline logout button is hidden on mobile)', () => {
    const html = read('index.html');
    const profile = html.slice(html.indexOf('id="sari-profile-menu"'), html.indexOf('id="sari-profile-menu"') + 1200);
    expect(profile).toContain('auth.logout()');
    expect(profile).toContain('logoutWord');
  });

  it('mobile CSS keeps the action group right-aligned and menus viewport-safe', () => {
    const css = read('css/styles.css');
    expect(css).not.toContain('.topbar-overflow-wrap{margin-inline-start:auto}');
    expect(css).toContain('.topbar-overflow-lang{display:grid');
    expect(css).toContain('max-width:calc(100vw - 1rem)');
    expect(css).toContain('.profile-dropdown{position:fixed;top:calc(3.9rem');expect(css).toContain("grid-template-areas:'brand primary'");
  });
});
