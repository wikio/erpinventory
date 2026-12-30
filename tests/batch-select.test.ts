import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = any;

const batchSelectSource = readFileSync(join(process.cwd(), 'js/batch-select.js'), 'utf8');

function loadBatchSelect(stubs: { confirmResult?: boolean } = {}): { bs: AnyModule; holder: { exported: { filename: string; records: unknown[] } | null } } {
  const code = batchSelectSource.replace(/export\s*\{\s*\};?\s*$/, '') + '\nreturn BatchSelect;';
  const holder: { exported: { filename: string; records: unknown[] } | null } = { exported: null };
  const factory = new Function('window', 'SariUtils', 'DialogManager', code) as (...args: unknown[]) => AnyModule;
  const bs = factory(
    {},
    {
      escapeHtml: (value: unknown) => String(value ?? ''),
      exportToCSV: (records: unknown[], filename: string) => { holder.exported = { filename, records }; }
    },
    { confirm: async () => stubs.confirmResult !== false }
  );
  return { bs, holder };
}

describe('BatchSelect (traitement en lot)', () => {
  let bs: AnyModule;
  beforeEach(() => { bs = loadBatchSelect().bs; });

  it('suit la sélection par clé de module (toggle / isChecked / count / ids)', () => {
    bs.toggle('customers', 'c1', true);
    bs.toggle('customers', 'c2', true);
    bs.toggle('customers', 'c2', false);
    bs.toggle('suppliers', 's1', true);
    expect(bs.isChecked('customers', 'c1')).toBe(true);
    expect(bs.isChecked('customers', 'c2')).toBe(false);
    expect(bs.count('customers')).toBe(1);
    expect(bs.ids('customers')).toEqual(['c1']);
    expect(bs.count('suppliers')).toBe(1);
  });

  it('sélectionne / désélectionne toute la page et purge les ids disparus', () => {
    bs.toggleAll('orders', ['o1', 'o2', 'o3'], true);
    expect(bs.count('orders')).toBe(3);
    bs.toggleAll('orders', ['o1', 'o2'], false);
    expect(bs.ids('orders')).toEqual(['o3']);
    bs.toggle('orders', 'ghost', true);
    bs.prune('orders', ['o3']);
    expect(bs.ids('orders')).toEqual(['o3']);
    bs.clear('orders');
    expect(bs.count('orders')).toBe(0);
  });

  it('rend un en-tête « tout cocher » reflétant l’état de la page', () => {
    const partial = bs.header('lots', ['l1', 'l2'], 'LotsModule.render()');
    expect(partial).toContain('batch-select-th');
    expect(partial).toContain('toggleAll');
    expect(partial).not.toContain(' checked');
    bs.toggleAll('lots', ['l1', 'l2'], true);
    const full = bs.header('lots', ['l1', 'l2'], 'LotsModule.render()');
    expect(full).toContain('checked');
    expect(full).toContain('LotsModule.render()');
  });

  it('rend une case de ligne cochée seulement si l’élément est sélectionné', () => {
    bs.toggle('lots', 'l1', true);
    expect(bs.cell('lots', 'l1', 'M.render()')).toContain(' checked');
    expect(bs.cell('lots', 'l2', 'M.render()')).not.toContain(' checked');
    expect(bs.cell('lots', 'l1', 'M.render()')).toContain('batch-select-td');
  });

  it('rend une case adaptée aux cartes (label, pas de <td>)', () => {
    const html = bs.cardCell('users', 'u1', 'UsersModule.render()');
    expect(html).toContain('batch-select-card');
    expect(html).toContain('<label');
    expect(html).not.toContain('<td');
    bs.toggle('users', 'u1', true);
    expect(bs.cardCell('users', 'u1', 'UsersModule.render()')).toContain(' checked');
  });

  it('affiche la barre d’actions groupées seulement quand la sélection est non vide', () => {
    const actions = [{ id: 'export', label: 'Exporter CSV', icon: 'download' }, { id: 'delete', label: 'Supprimer', icon: 'trash-2', danger: true }];
    expect(bs.toolbar('orders', 'SalesModule', actions)).toBe('');
    bs.toggle('orders', 'o1', true);
    bs.toggle('orders', 'o2', true);
    const html = bs.toolbar('orders', 'SalesModule', actions);
    expect(html).toContain('2 sélectionné(s)');
    expect(html).toContain("SalesModule.batchAction('export')");
    expect(html).toContain("SalesModule.batchAction('delete')");
    expect(html).toContain('bg-red-600');
    expect(html).toContain('Effacer la sélection');
  });

  it('exporte en CSV les enregistrements fournis et gère le cas vide', () => {
    const loaded = loadBatchSelect();
    loaded.bs.exportCsv('fichier.csv', []);
    expect(loaded.holder.exported).toBeNull();
    loaded.bs.exportCsv('fichier.csv', [{ id: 'o1' }]);
    expect(loaded.holder.exported?.filename).toBe('fichier.csv');
    expect(loaded.holder.exported?.records).toEqual([{ id: 'o1' }]);
  });

  it('confirme une suppression groupée via la modal stylée', async () => {
    const ok = loadBatchSelect({ confirmResult: true }).bs;
    await expect(ok.confirmDelete(3)).resolves.toBe(true);
    const ko = loadBatchSelect({ confirmResult: false }).bs;
    await expect(ko.confirmDelete(3)).resolves.toBe(false);
  });
});
