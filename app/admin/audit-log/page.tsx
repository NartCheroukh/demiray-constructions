import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';

export default async function AdminAuditLogPage() {
  await requireAdmin();
  const entries = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { user: { select: { name: true, email: true, role: true } } },
  });

  return <div className="admin-dashboard">
    <header className="admin-page-heading">
      <div><p className="eyebrow"><span />YÖNETİM DENETİMİ</p><h1>Audit Log</h1></div>
      <span>Son {entries.length} kayıt</span>
    </header>
    <section className="admin-panel admin-audit-list" aria-label="Denetim kayıtları">
      <div className="admin-audit-table-head"><span>TARİH</span><span>İŞLEM</span><span>KULLANICI</span><span>AYRINTI</span></div>
      {entries.map((entry) => <article className="admin-audit-row" key={entry.id}>
        <time dateTime={entry.createdAt.toISOString()}>{entry.createdAt.toLocaleString('tr-TR')}</time>
        <div><strong>{entry.action.replace(/_/g, ' ')}</strong><small>{entry.entity}{entry.entityId ? ` · ${entry.entityId}` : ''}</small></div>
        <span>{entry.user?.name ?? entry.user?.email ?? 'Sistem'}{entry.user?.role ? ` · ${entry.user.role}` : ''}</span>
        <code title={entry.metadata ?? undefined}>{entry.metadata ?? '—'}</code>
      </article>)}
      {!entries.length && <p className="admin-empty-state">Henüz denetim kaydı yok.</p>}
    </section>
  </div>;
}