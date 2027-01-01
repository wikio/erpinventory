import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');
const { TRANSLATIONS } = (await import('../js/config.js')) as unknown as {
  TRANSLATIONS: Record<string, Record<string, string>>;
};

const TENDER_KEYS = [
  'tenderEditTitle', 'tenderNewTitle', 'shipmentEditTitle', 'shipmentNewTitle',
  'tenderColOrder', 'tenderColCode', 'tenderColLot', 'tenderColRef',
  'tenderColTitle', 'tenderColCategory', 'tenderColAmount',
  'tenderColDeadline', 'tenderColStatus', 'tenderColDocs'
];
const SEARCH_KEYS = [
  'globalSearchHint', 'globalSearchShortcuts',
  'searchGroupProducts', 'searchGroupTenders', 'searchGroupShipments', 'searchGroupCustomers',
  'searchNoResults', 'searchLotLabel', 'incotermWord'
];
const HEADER_KEYS = [
  'topbarSubtitle', 'topbarQuickSearch', 'topbarQuickSearchTitle',
  'topbarOfflineTest', 'topbarSimulateOffline', 'syncQueueTitle',
  'topbarThemesTitle', 'inlineTranslationActivate', 'inlineTranslationDeactivate',
  'topbarMoreActions', 'closeMenuLabel'
];
const DASHBOARD_KEYS = [
  'allPeriods', 'allRegisters', 'dashboardFilters', 'resetFilters', 'filtersHelp',
  'quoteDoc', 'salesInvoiceDoc', 'docDeliveryNote', 'docRouteInvoice', 'salesOrderDoc',
  'purchaseQuoteDoc', 'purchaseOrderDoc', 'docReceipt', 'purchaseInvoiceDoc',
  'statusPaid', 'statusSent', 'statusDraft', 'statusDelivered', 'statusReceived',
  'statusClosed', 'statusPending', 'statusCancelled', 'statusApproved', 'statusPartial',
  'stageTodo', 'stageDoing', 'stageReview', 'stageDone',
  'priorityUrgent', 'priorityHigh', 'priorityNormal', 'priorityLow',
  'gedOtherCategory', 'noDataPeriod', 'piecesWord', 'revenuePeriod',
  'horsDevis', 'purchasesPeriod', 'horsQuote', 'commercialPieces', 'salesPurchasesPiecesSub',
  'openMissions', 'overdueMissions', 'missionsDoneWord', 'gedFiles', 'totalVolume',
  'salesWord', 'purchasesWord', 'monthlyEvolution', 'salesByStatus', 'purchasesByStatus',
  'topCustomers', 'topSuppliers', 'piecesByType', 'missionsStatsTitle', 'missionsByStatus',
  'missionsUnit', 'missionsByPriority', 'gedStatsTitle', 'filesWord', 'categoriesWord',
  'gedFilesByType', 'recentFiles', 'commercialStats'
];

describe('tenders / shipments / global search / dashboard filters / admin header translated', () => {
  it('all keys exist in the three packs with real ar/en wording', () => {
    for (const key of [...TENDER_KEYS, ...SEARCH_KEYS, ...HEADER_KEYS, ...DASHBOARD_KEYS]) {
      for (const lang of ['fr', 'ar', 'en'] as const) {
        expect(TRANSLATIONS[lang][key], `${lang}.${key}`).toBeTruthy();
      }
      expect(TRANSLATIONS.ar[key], `ar!=fr ${key}`).not.toBe(TRANSLATIONS.fr[key]);
      // 'Lot' / 'Incoterm' are identical loanwords in French and English.
      if (!['tenderColLot', 'searchLotLabel', 'incotermWord', 'missionsStatsTitle', 'missionsUnit'].includes(key)) {
        expect(TRANSLATIONS.en[key], `en!=fr ${key}`).not.toBe(TRANSLATIONS.fr[key]);
      }
    }
    // User-specified checks
    expect(TRANSLATIONS.ar.allPeriods).toBe('كل الفترات'); // « الفترة : Toutes périodes »
    expect(TRANSLATIONS.ar.tenderEditTitle).toBe('تعديل المناقصة / الاستشارة');
    expect(TRANSLATIONS.ar.newFiscalYear).toBe('سنة مالية جديدة'); // « + Nouvel exercice »
    expect(TRANSLATIONS.ar.topbarSimulateOffline).toBe('محاكاة انقطاع الاتصال');
    const counts = ['fr', 'ar', 'en'].map((l) => Object.keys(TRANSLATIONS[l]).length);
    expect(counts[0]).toBe(counts[1]);
    expect(counts[1]).toBe(counts[2]);
  });

  it('tenders modal + columns and shipment modal render via i18n.t', () => {
    const tenders = read('js/modules/tenders.js');
    expect(tenders).toContain("i18n.t(tenderId?'tenderEditTitle':'tenderNewTitle'");
    expect(tenders).not.toContain("'Modifier l\\'Appel d\\'Offres / Consultation'");
    for (const key of ['tenderColOrder', 'tenderColCode', 'tenderColLot', 'tenderColRef', 'tenderColTitle', 'tenderColCategory', 'tenderColAmount', 'tenderColDeadline', 'tenderColStatus', 'tenderColDocs']) {
      expect(tenders).toContain(`i18n.t('${key}'`);
    }
    expect(tenders).not.toContain("'Objet du Marché & Institution','TendersModule.render()'");
    const shipments = read('js/modules/import-export.js');
    expect(shipments).toContain("i18n.t(shipmentId?'shipmentEditTitle':'shipmentNewTitle'");
    expect(shipments).not.toContain("'Modifier l\\'Expédition Import / Export'");
  });

  it('global search (Ctrl+K) and admin header no longer contain hard-coded French', () => {
    const appJs = read('js/app.js');
    expect(appJs).toContain("i18n.t('globalSearchHint'");
    expect(appJs).toContain("i18n.t('globalSearchShortcuts'");
    expect(appJs).toContain("i18n.t('searchGroupTenders'");
    expect(appJs).toContain("i18n.t('searchNoResults'");
    expect(appJs).not.toContain('>Produits & Consommables Médicaux</div>');
    const html = read('index.html');
    for (const attr of ['data-i18n="topbarSubtitle"', 'data-i18n="topbarQuickSearch"', 'data-i18n-title="topbarQuickSearchTitle"', 'data-i18n-title="topbarSimulateOffline"', 'data-i18n="topbarOfflineTest"', 'data-i18n-title="syncQueueTitle"', 'data-i18n-title="notificationsCenter"', 'data-i18n-title="topbarThemesTitle"', 'data-i18n-title="inlineTranslationActivate"', 'data-i18n-title="myProfile"', 'data-i18n-title="logoutWord"', 'data-i18n-title="topbarMoreActions"', 'data-i18n-aria-label="closeMenuLabel"']) {
      expect(html).toContain(attr);
    }
    expect(html).not.toContain('Simuler انقطاع الاتصال / Hors Ligne');
    expect(html).not.toContain('[Test Offline]');
  });

  it('product title correction: تعديل المنتج الطبي removed, تعديل المنتج used instead', () => {
    const moduleTranslations = read('js/module-translations.js');
    expect(moduleTranslations).not.toContain('تعديل المنتج الطبي');
    expect(moduleTranslations).toContain("'Modifier le Produit Médical','تعديل المنتج','Edit Medical Product'");
    expect(read('js/ui-copy.js')).toContain('uiCopyCatalogVersion===20');
  });
});
