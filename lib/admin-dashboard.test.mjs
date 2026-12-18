import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import dashboardModule from '../app/admin/page.tsx';
import { prisma } from './prisma.ts';

test('new quote dashboard excludes requests that are no longer new', async () => {
  const quotes = [
    { id: '1', name: 'Yeni', surname: 'Talep', productName: 'NewQuote', requestedQty: 1, status: 'YENI' },
    { id: '2', name: 'Eski', surname: 'Talep', productName: 'OldQuote', requestedQty: 1, status: 'CEVAPLANDI' },
  ];
  const methods = [
    [prisma.product, 'count', async () => 0],
    [prisma.order, 'count', async () => 0],
    [prisma.user, 'count', async () => 0],
    [prisma.order, 'aggregate', async () => ({ _sum: { total: null } })],
    [prisma.quoteRequest, 'count', async () => 1],
    [prisma.product, 'findMany', async () => []],
    [prisma.order, 'findMany', async () => []],
    [prisma.quoteRequest, 'findMany', async (query) =>
      quotes.filter((quote) => !query.where?.status || quote.status === query.where.status)],
  ];
  const originals = methods.map(([model, method]) => model[method]);
  methods.forEach(([model, method, replacement]) => { model[method] = replacement; });
  try {
    const markup = renderToStaticMarkup(await dashboardModule.default());
    assert.match(markup, /NewQuote/);
    assert.doesNotMatch(markup, /OldQuote/);
  } finally {
    methods.forEach(([model, method], index) => { model[method] = originals[index]; });
  }
});
