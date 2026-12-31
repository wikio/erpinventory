import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

describe('notification center page (module, menu, rights-aware visibility)', () => {
  it('ships a dedicated module with filters, actions and importance mapping', () => {
    const source = read('js/modules/notifications.js');
    expect(source).toContain('visibleNotifications');
    expect(source).toContain('filteredNotifications');
    expect(source).toContain('markAllRead');
    expect(source).toContain('resolveTarget');
    expect(source).toContain('importanceOf');
    expect(source).toContain('statusFilter');
    expect(source).toContain('importanceFilter');
    expect(source).toContain('typeFilter');
    expect(source).toContain('moduleFilter');
    expect(source).toContain('window.NotificationsModule');
  });

  it('hides notifications whose linked module the user cannot view', () => {
    const source = read('js/modules/notifications.js');
    expect(source).toContain("!target?.module || this.can(target.module, 'view')");
    expect(source).toContain('targetUserId === this.currentUserId()');
  });

  it('is registered in the loader, routes and sidebar menu', () => {
    expect(read('src/module-loader.ts')).toContain("notifications: () => importModule(() => import('../js/modules/notifications.js'), 'NotificationsModule')");
    const app = read('js/app.js');
    expect(app).toContain("'notifications', 'inventory'");
    expect(app).toContain('sari-notif-badge-menu');
    expect(app).toContain("window.app.navigate('notifications')");
    const index = read('index.html');
    expect(index).toContain('data-nav-item="notifications"');
    expect(index).toContain('Centre de notifications');
  });

  it('derives importance with icons and colors', () => {
    const source = read('js/modules/notifications.js');
    expect(source).toContain("['near_expiry', 'tender_deadline', 'stock_alert', 'alert', 'invoice_overdue']");
    expect(source).toContain("n.status === 'failed'");
    expect(source).toContain("'#ef4444'");
    expect(source).toContain("'#ebb51a'");
    expect(source).toContain("'#009cc5'");
  });

  it('links to the module/piece and marks read on open', () => {
    const source = read('js/modules/notifications.js');
    expect(source).toContain('await window.app.navigate(target.module)');
    expect(source).toContain('DocumentDetailModule?.open');
    expect(source).toContain('markRead(id, true, { silent: true })');
  });
});
