import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProformaEmailStatus } from '@prisma/client';
import { requireAdmin } from '@/lib/admin-access';
import { prisma } from '@/lib/prisma';
import { getProformaDocument, getProformaEmailContent, getProformaEmailMode } from '@/lib/proforma';
import { previewProformaEmailAction, simulateProformaEmailAction } from '../actions';

const emailStatusLabels: Record<ProformaEmailStatus, string> = {
  PREVIEW: 'E-posta önizlemesi',
  SIMULATED: 'DEMO · Gönderilmedi',
  DISABLED: 'Gönderim devre dışı',
  FAILED: 'Gönderim başarısız',
  SENT: 'Gönderildi',
};

export default async function ProformaDetailPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ created?: string; email?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  await requireAdmin();
  const proforma = await prisma.proforma.findUnique({
    where: { id: params.id },
    include: { order: { select: { orderNumber: true } }, emailLogs: { orderBy: { createdAt: 'desc' } } },
  });
  if (!proforma) notFound();

  const snapshot = await getProformaDocument(proforma.snapshotJson);
  const email = getProformaEmailContent(snapshot);
  const canSimulateEmail = proforma.kind === 'DEMO' && getProformaEmailMode() === 'DEMO';
  const notice = searchParams.created === '1'
    ? 'Proforma kaydedildi ve gerçek PDF oluşturuldu.'
    : searchParams.email === 'preview'
      ? 'E-posta önizlemesi kaydedildi; e-posta gönderilmedi.'
      : searchParams.email === 'simulated'
        ? 'DEMO e-posta simülasyonu tamamlandı; durum GÖNDERİLMEDİ. Gerçek e-posta gönderilmedi.'
        : searchParams.email === 'disabled'
          ? 'Gönderim kapalı. Gerçek e-posta gönderilmedi.'
          : null;

  return (
    <div className="admin-dashboard">
      <header className="admin-page-heading">
        <div><p className="eyebrow"><span />{proforma.kind === 'DEMO' ? 'MANUEL DEMO BELGE' : snapshot.creationMode === 'AUTOMATIC' ? 'OTOMATİK SİPARİŞ BELGESİ' : 'MANUEL SİPARİŞ BELGESİ'}</p><h1>{proforma.number}</h1></div>
        <div className="proforma-heading-actions"><Link className="admin-action-button" href="/admin/proforma">Listeye dön</Link><a className="admin-action-button" href={`/api/admin/proformas/${proforma.id}/pdf?download=1`}>PDF indir</a></div>
      </header>
      {notice && <p className={`proforma-notice ${searchParams.email === 'simulated' ? 'is-success' : ''}`} role="status">{notice}</p>}
      <section className="admin-panel proforma-preview-panel">
        <header className="admin-panel-heading"><div><h2>PDF önizleme</h2><p>{proforma.order?.orderNumber ? `Sipariş ${proforma.order.orderNumber} · ` : ''}{snapshot.buyer.companyName || snapshot.buyer.name} · {proforma.createdAt.toLocaleString('tr-TR')}</p></div></header>
        <iframe className="proforma-pdf-frame" title={`PDF önizleme ${proforma.number}`} src={`/api/admin/proformas/${proforma.id}/pdf`} />
      </section>
      <section className="admin-panel proforma-email-panel">
        <header className="admin-panel-heading"><div><h2>E-posta önizleme</h2><p>Ek dosya: <a href={`/api/admin/proformas/${proforma.id}/pdf?download=1`}>{email.filename}</a></p></div></header>
        <dl className="proforma-email-fields"><div><dt>Alıcı</dt><dd>{email.recipient || 'Müşteri e-postası belirtilmemiş'}</dd></div><div><dt>Konu</dt><dd>{email.subject}</dd></div></dl>
        <pre className="proforma-email-body">{email.body}</pre>
        <div className="proforma-email-actions">
          <form action={previewProformaEmailAction}><input type="hidden" name="proformaId" value={proforma.id} /><button className="admin-action-button" type="submit">Önizleme kaydı oluştur</button></form>
          {canSimulateEmail ? (
            <form action={simulateProformaEmailAction}><input type="hidden" name="proformaId" value={proforma.id} /><button className="admin-action-button proforma-primary-action" type="submit">{proforma.emailLogs.some((log) => log.status === ProformaEmailStatus.SIMULATED) ? 'Aynı PDF ile demo gönderimini yeniden simüle et' : 'Demo gönderimini simüle et'}</button></form>
          ) : <p className="proforma-helper">Gerçek e-posta gönderimi kapalıdır. Simülasyon yalnızca DEMO modunda demo proformalar için kullanılabilir.</p>}
        </div>
      </section>
      <section className="admin-panel proforma-email-panel">
        <header className="admin-panel-heading"><div><h2>Gönderim geçmişi</h2><p>{proforma.emailLogs.length} kayıt</p></div></header>
        {proforma.emailLogs.length ? <div className="proforma-log-list">{proforma.emailLogs.map((log) => <article key={log.id}><strong>{emailStatusLabels[log.status]}</strong><span>{log.recipient || 'Alıcı belirtilmemiş'}</span><time dateTime={log.createdAt.toISOString()}>{log.createdAt.toLocaleString('tr-TR')}</time></article>)}</div> : <p className="proforma-helper">Henüz e-posta önizlemesi veya simülasyonu yapılmadı.</p>}
      </section>
    </div>
  );
}
