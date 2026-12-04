import assert from 'node:assert/strict';
import test from 'node:test';
import { errorMetadata } from './translation-service';

test('normalizes arbitrary thrown values without assuming Error properties', () => {
  assert.deepEqual(errorMetadata(null), {
    statusCode: null,
    message: 'DeepL isteği başarısız oldu.',
    traceId: null,
  });
  assert.deepEqual(errorMetadata('DeepL is unavailable'), {
    statusCode: null,
    message: 'DeepL is unavailable',
    traceId: null,
  });
  assert.deepEqual(errorMetadata(Object.assign(new Error('DeepL is unavailable'), { statusCode: 503, traceId: 'request-1' })), {
    statusCode: 503,
    message: 'DeepL is unavailable',
    traceId: 'request-1',
  });
  assert.deepEqual(errorMetadata({ message: 'Connection failed', statusCode: '503', traceId: 7 }), {
    statusCode: null,
    message: 'Connection failed',
    traceId: null,
  });
});
