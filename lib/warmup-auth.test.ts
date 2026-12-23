import assert from 'node:assert/strict';
import {test} from 'node:test';
import {warmupSignature, validWarmupSignature} from './warmup-auth';
test('background trigger requires a valid recent signature',()=>{
  const now=1770000000000, stamp=String(now);
  const sign=warmupSignature('test-only',stamp);
  assert.equal(validWarmupSignature('test-only',stamp,sign,now),true);
  assert.equal(validWarmupSignature('test-only',stamp,sign,now+60_001),false);
  assert.equal(validWarmupSignature('wrong',stamp,sign,now),false);
  assert.equal(validWarmupSignature('test-only',stamp,'invalid',now),false);
});
