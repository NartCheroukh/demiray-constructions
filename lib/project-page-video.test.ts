import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { costPlanVideoEmbedUrl, costPlanVideoSchema, youtubeEmbedUrl } from './project-page-video';

test('accepts supported YouTube links and generates a fixed privacy-enhanced embed URL', () => {
  const expected = 'https://www.youtube-nocookie.com/embed/abcDEF123_-';
  for (const url of [
    'https://www.youtube.com/watch?v=abcDEF123_-&t=12',
    'https://youtu.be/abcDEF123_-',
    'https://m.youtube.com/shorts/abcDEF123_-',
    'https://www.youtube.com/live/abcDEF123_-',
    'https://www.youtube-nocookie.com/embed/abcDEF123_-',
  ]) assert.equal(youtubeEmbedUrl(url), expected);
});

test('rejects invalid URLs and does not render a disabled video', () => {
  for (const url of [
    '',
    'http://youtube.com/watch?v=abcDEF123_-',
    'https://youtube.com.evil.example/watch?v=abcDEF123_-',
    'https://youtube.com@evil.example/watch?v=abcDEF123_-',
    'https://youtube.com:444/watch?v=abcDEF123_-',
    'https://youtu.be/not-an-id',
    'https://youtu.be/abcDEF123_-/extra',
    'javascript:alert(1)',
  ]) assert.equal(youtubeEmbedUrl(url), null);
  assert.equal(costPlanVideoEmbedUrl(false, 'https://youtu.be/abcDEF123_-'), null);
  assert.equal(costPlanVideoEmbedUrl(true, 'https://youtu.be/abcDEF123_-'), 'https://www.youtube-nocookie.com/embed/abcDEF123_-');
});

test('video can be saved disabled without a URL, but enabling requires a valid URL', () => {
  assert.equal(costPlanVideoSchema.safeParse({ videoEnabled: 'false', videoUrl: '' }).success, true);
  assert.equal(costPlanVideoSchema.safeParse({ videoEnabled: 'true', videoUrl: '' }).success, false);
  assert.equal(costPlanVideoSchema.safeParse({ videoEnabled: 'false', videoUrl: 'https://example.com' }).success, false);
  assert.equal(costPlanVideoSchema.safeParse({ videoEnabled: 'true', videoUrl: 'https://youtu.be/abcDEF123_-' }).success, true);
});
