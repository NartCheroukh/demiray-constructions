'use server';

import { headers } from 'next/headers';
import { isLocalProformaDemoRequest } from '@/lib/proforma-demo-access';
import {
  createOfflineDemoOrderProforma,
  createOfflineDemoPdf,
  simulateOfflineDemoEmail,
} from '@/lib/proforma-offline';

type DocumentIdentity = {
  number: string;
  issuedAt: string;
  orderNumber?: string;
  orderDate?: string;
};

async function assertLocalDemoRequest() {
  const requestHeaders = await headers();
  if (!isLocalProformaDemoRequest(requestHeaders.get('host'), requestHeaders.get('origin'))) {
    throw new Error('Offline demo yalnızca yerel geliştirme ortamında kullanılabilir.');
  }
}

export async function createOfflineDemoPdfAction(input: unknown) {
  await assertLocalDemoRequest();
  const { snapshot, pdf } = await createOfflineDemoPdf(input);
  return {
    number: snapshot.number,
    issuedAt: snapshot.issuedAt,
    pdfBase64: pdf.toString('base64'),
  };
}

export async function simulateOfflineDemoEmailAction(input: unknown, identity: DocumentIdentity) {
  await assertLocalDemoRequest();
  return simulateOfflineDemoEmail(input, identity);
}

export async function completeOfflineDemoOrderAction(
  input: unknown,
  idempotencyKey: string,
  paymentVerified: boolean,
) {
  await assertLocalDemoRequest();
  const result = await createOfflineDemoOrderProforma(input, idempotencyKey, paymentVerified);
  return {
    orderNumber: result.orderNumber,
    number: result.number,
    issuedAt: result.issuedAt,
    pdfBase64: result.pdf.toString('base64'),
    email: result.email,
    emailStatus: 'DEMO_NOT_SENT' as const,
  };
}
