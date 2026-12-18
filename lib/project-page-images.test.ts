import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { defaultCostPlanImage, removedProjectImage, resolveProjectPageImage } from './project-page-images';

test('cost plan uses the supplied default only until an image is configured or removed', () => {
  assert.deepEqual(resolveProjectPageImage('maliyet-yonetimi', 0, null, null), { id: null, url: defaultCostPlanImage });
  assert.deepEqual(resolveProjectPageImage('maliyet-yonetimi', 0, 'asset-1', '/uploaded.webp'), { id: 'asset-1', url: '/uploaded.webp' });
  assert.deepEqual(resolveProjectPageImage('maliyet-yonetimi', 0, removedProjectImage, null), { id: removedProjectImage, url: null });
  assert.deepEqual(resolveProjectPageImage('maliyet-yonetimi', 0, 'missing', null), { id: 'missing', url: null });
});

test('other project images retain their existing empty state', () => {
  assert.deepEqual(resolveProjectPageImage('mimari-tasarim', 0, null, null), { id: null, url: null });
  assert.deepEqual(resolveProjectPageImage('maliyet-yonetimi', 1, null, null), { id: null, url: null });
});
