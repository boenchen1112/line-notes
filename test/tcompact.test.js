import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeCall, decodeReply, stringField } from '../src/tcompact.js';
import { replyBytes } from '../test-support/helpers.js';

test('encodes approveChannelAndIssueChannelToken call to known bytes', () => {
  const buf = encodeCall('approveChannelAndIssueChannelToken', 1, [stringField(1, '1341209850')]);
  const name = 'approveChannelAndIssueChannelToken';
  const expected = Buffer.concat([
    Buffer.from([0x82, 0x21, 0x01, name.length]), Buffer.from(name),
    Buffer.from([0x18, 10]), Buffer.from('1341209850'), Buffer.from([0x00]),
  ]);
  assert.deepEqual(buf, expected);
});

test('decodes reply; channel token is result field 5', () => {
  const r = decodeReply(replyBytes('TOK_FIXTURE'));
  assert.equal(r.type, 2);
  assert.equal(r.method, 'approveChannelAndIssueChannelToken');
  assert.equal(r.fields[0][5], 'TOK_FIXTURE');
  assert.equal(r.fields[0][1], 'chid');
});

test('rejects garbage', () => {
  assert.throws(() => decodeReply(Buffer.from([1, 2, 3])));
});
