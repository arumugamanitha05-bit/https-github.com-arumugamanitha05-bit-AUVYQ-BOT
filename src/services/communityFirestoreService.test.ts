import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuthorHandle,
  formatCommunityTimestamp,
  sanitizeAttachmentMeta,
  sanitizeCommunityId,
} from './communityFirestoreService';

test('sanitizeCommunityId strips invalid path characters and preserves valid IDs', () => {
  assert.equal(sanitizeCommunityId('post_123-abc'), 'post_123-abc');
  assert.equal(sanitizeCommunityId('../evil/path?x=1'), 'evil_path_x_1');
  assert.ok(sanitizeCommunityId('///', 'post').startsWith('post_'));
});

test('buildAuthorHandle creates bounded lowercase handle with @ prefix', () => {
  assert.equal(buildAuthorHandle('Arumugan A.', 'uid123'), '@arumugan_a');
  assert.equal(buildAuthorHandle('!!!', 'AbC999'), '@trader_abc999');
});

test('sanitizeAttachmentMeta rejects data URLs/external arbitrary URLs and accepts /api/community/media paths', () => {
  assert.equal(
    sanitizeAttachmentMeta({
      id: 'att_1',
      name: 'secret.png',
      mimeType: 'image/png',
      sizeBytes: 1200,
      kind: 'IMAGE',
      url: 'data:image/png;base64,AAAA',
    }),
    null
  );

  assert.equal(
    sanitizeAttachmentMeta({
      id: 'att_2',
      name: 'evil.png',
      mimeType: 'image/png',
      sizeBytes: 1200,
      kind: 'IMAGE',
      url: 'https://evil.example.com/payload.png',
    }),
    null
  );

  const valid = sanitizeAttachmentMeta({
    id: 'att_3',
    name: 'guide.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 42000,
    kind: 'PDF',
    url: '/api/community/media/cm_1794580000_a1b2c3d4e5f6.pdf',
  });
  assert.ok(valid);
  assert.equal(valid?.kind, 'PDF');
  assert.equal(valid?.url, '/api/community/media/cm_1794580000_a1b2c3d4e5f6.pdf');
});

test('formatCommunityTimestamp renders Tamil and English relative times', () => {
  const nowIso = new Date().toISOString();
  assert.equal(formatCommunityTimestamp(undefined, nowIso, 'en'), 'Just now');
  assert.equal(formatCommunityTimestamp(undefined, nowIso, 'ta'), 'இப்போது');

  const tenMinAgoIso = new Date(Date.now() - 10 * 60_000).toISOString();
  assert.equal(formatCommunityTimestamp(undefined, tenMinAgoIso, 'en'), '10m ago');
  assert.equal(formatCommunityTimestamp(undefined, tenMinAgoIso, 'ta'), '10 நிமி. முன்');
});
