import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('shared dialog forms (readable, responsive, charter-styled)', () => {
  const dialogs = () => source('js/dialogs.js');
  const styles = () => source('css/styles.css');

  it('widens multi-field forms automatically and supports rich field annotations', () => {
    const dialogSource = dialogs();
    // Forms with 4+ fields open in the wide variant; others stay compact.
    expect(dialogSource).toContain('fields.length >= 4');
    expect(dialogSource).toContain('sari-dialog-wide');
    // Per-field affordances: span, required marker, help icon, hint, placeholder, empty select option.
    expect(dialogSource).toContain('sari-dialog-field-span');
    expect(dialogSource).toContain('sari-dialog-required');
    expect(dialogSource).toContain('sari-dialog-help');
    expect(dialogSource).toContain('sari-dialog-hint');
    expect(dialogSource).toContain('field.emptyLabel');
    expect(dialogSource).toContain('field.placeholder');
    expect(dialogSource).toContain('field.inputMode');
  });

  it('styles the dialog with the charter: wide card, two-column fields, readable inputs, sticky footer', () => {
    const css = styles();
    expect(css).toContain('.sari-dialog-wide { width: min(64rem,100%)');
    expect(css).toContain('.sari-dialog-wide .sari-dialog-fields');
    expect(css).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(css).toContain('.sari-dialog-field-span { grid-column:1/-1; }');
    // Comfortable touch targets and font sizes inside dialogs.
    expect(css).toContain('.sari-dialog-card .doc-input { min-height:2.8rem');
    expect(css).toContain('font-size:.95rem');
    expect(css).toContain('position:sticky');
    // Responsive: single column and full-width action buttons on small screens.
    expect(css).toContain('@media(max-width:640px){.sari-dialog-fields,.sari-dialog-wide .sari-dialog-fields{grid-template-columns:1fr}');
    // Stacking contract kept for nested manager dialogs.
    expect(css).toContain('z-index: 200');
  });

  it('makes the trade-register legal form a select with the Algerian legal-form types', () => {
    const moduleSource = source('js/modules/commerce-direction.js');
    expect(moduleSource).toContain('legalFormOptions');
    for (const code of ['EI', 'EURL', 'SARL', 'SPA', 'SNC', 'SCS', 'SCA']) {
      expect(moduleSource).toContain(`'${code}'`);
    }
    // The legalForm field is a select with help text, not a free-text input.
    expect(moduleSource).toContain("name:'legalForm'");
    expect(moduleSource).toContain("type:'select',value:old.legalForm");
    expect(moduleSource).toContain('legalFormHelp');
    expect(moduleSource).toContain('selectLegalForm');
    // Legacy free-text values are preserved as a selectable option.
    expect(moduleSource).toContain('options.unshift({value:current,label:current})');
  });

  it('provides the legal-form labels in the FR/EN/AR packs', () => {
    for (const lang of ['fr', 'en', 'ar']) {
      const pack = JSON.parse(source(`content/translations/${lang}.json`));
      expect(pack.legalFormSARL).toBeTruthy();
      expect(pack.legalFormSPA).toBeTruthy();
      expect(pack.legalFormHelp).toBeTruthy();
      expect(pack.selectLegalForm).toBeTruthy();
    }
  });
});
