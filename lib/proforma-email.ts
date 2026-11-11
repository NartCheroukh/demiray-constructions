export type ProformaEmailMessage = {
  recipient: string;
  subject: string;
  body: string;
  attachment: {
    filename: string;
    contentType: 'application/pdf';
    content: Buffer;
  };
};

export type ProformaEmailAdapter = {
  mode: 'DEMO' | 'LIVE';
  send(message: ProformaEmailMessage): Promise<'SIMULATED' | 'SENT'>;
};

export function getMockProformaEmailAdapter(): ProformaEmailAdapter {
  return {
    mode: 'DEMO',
    async send() {
      return 'SIMULATED';
    },
  };
}

export function getProformaEmailAdapter(): ProformaEmailAdapter {
  const configuredMode = process.env.PROFORMA_EMAIL_MODE?.trim().toUpperCase();
  if (!configuredMode || configuredMode === 'DEMO') {
    return getMockProformaEmailAdapter();
  }

  return {
    mode: 'LIVE',
    async send() {
      throw new Error('Canlı e-posta sağlayıcısı bağlanmadı; gerçek e-posta gönderilmedi.');
    },
  };
}
