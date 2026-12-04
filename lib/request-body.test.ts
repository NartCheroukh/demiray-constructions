import assert from 'node:assert/strict';
import test from 'node:test';
import { readRequestBody, RequestBodyTooLargeError } from './request-body';

test('reads JSON request bodies when content-length is absent', async () => {
  const request = new Request('http://localhost/api/project-reviews', {
    method: 'POST',
    body: JSON.stringify({ content: 'A review' }),
    headers: { 'content-type': 'application/json' },
  });

  assert.equal(request.headers.has('content-length'), false);
  const body = await readRequestBody(request, 10_000);
  assert.deepEqual(JSON.parse(body.toString('utf8')), { content: 'A review' });
});

test('rejects request bodies that exceed the configured byte limit', async () => {
  const request = new Request('http://localhost/api/project-reviews', {
    method: 'POST',
    body: JSON.stringify({ content: 'x'.repeat(10_000) }),
    headers: { 'content-type': 'application/json' },
  });

  await assert.rejects(readRequestBody(request, 10_000), RequestBodyTooLargeError);
});

test('accepts a JSON request body exactly at the configured byte limit', async () => {
  const prefix = '{"content":"';
  const suffix = '"}';
  const json = `${prefix}${'x'.repeat(10_000 - Buffer.byteLength(prefix) - Buffer.byteLength(suffix))}${suffix}`;
  const request = new Request('http://localhost/api/project-reviews', {
    method: 'POST',
    body: json,
    headers: { 'content-type': 'application/json' },
  });

  assert.equal(Buffer.byteLength(json), 10_000);
  assert.equal((await readRequestBody(request, 10_000)).byteLength, 10_000);
});
