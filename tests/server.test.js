// Run with: npm test   (Node's built-in test runner, no dependencies)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Use a throwaway data folder so tests never touch a real radio's state.
process.env.RADIO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'office-radio-test-'));
process.env.RADIO_JINGLES = path.join(process.env.RADIO_DATA, 'jingles');
const { parseYouTube, fairOrder, cuePoints, _state } = require('../server.js');

test('accepts YouTube, YouTube Music and short links', () => {
  assert.deepStrictEqual(parseYouTube('https://www.youtube.com/watch?v=jNQXAC9IVRw'),
    { kind: 'video', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' });
  assert.deepStrictEqual(parseYouTube('https://youtu.be/jNQXAC9IVRw?si=abc'),
    { kind: 'video', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' });
  assert.deepStrictEqual(parseYouTube('https://music.youtube.com/watch?v=jNQXAC9IVRw&list=RDAMVM'),
    { kind: 'video', url: 'https://music.youtube.com/watch?v=jNQXAC9IVRw' });
  assert.deepStrictEqual(parseYouTube('https://www.youtube.com/playlist?list=PLabcdef123'),
    { kind: 'playlist', url: 'https://www.youtube.com/playlist?list=PLabcdef123' });
});

test('rejects other sites and junk', () => {
  for (const bad of ['https://example.com/watch?v=jNQXAC9IVRw', 'not a url', 'javascript:alert(1)',
    'https://youtube.com.evil.example/watch?v=jNQXAC9IVRw', 'https://www.youtube.com/watch?v=--rm -rf']) {
    assert.strictEqual(parseYouTube(bad), null, bad);
  }
});

test('fair order rotates between people', () => {
  const s = _state();
  s.lastPlayed = {};
  s.queue = [];
  let t = 1;
  for (const [user, title] of [['A', 'A1'], ['A', 'A2'], ['A', 'A3'], ['B', 'B1'], ['C', 'C1']]) {
    s.queue.push({ id: title, vid: title.padEnd(11, 'x'), title, user, addedAt: t++, status: 'ready' });
  }
  assert.deepStrictEqual(fairOrder().map(q => q.title), ['A1', 'B1', 'C1', 'A2', 'A3']);
  // B played a moment ago: those who never played go first, then B before A's second song
  s.lastPlayed = { B: Date.now() };
  assert.deepStrictEqual(fairOrder().map(q => q.title), ['A1', 'C1', 'B1', 'A2', 'A3']);
});

test('failed downloads are left out of the order', () => {
  const s = _state();
  s.lastPlayed = {};
  s.queue = [
    { id: '1', title: 'ok', user: 'A', addedAt: 1, status: 'ready' },
    { id: '2', title: 'broken', user: 'B', addedAt: 2, status: 'error' },
  ];
  assert.deepStrictEqual(fairOrder().map(q => q.title), ['ok']);
});

test('cue points skip silent intros and outros', () => {
  // 2 s silence, 20 s sound, 2 s silence at 10 frames per second
  const rms = Buffer.from([...Array(20).fill(0), ...Array(200).fill(120), ...Array(20).fill(0)]);
  fs.writeFileSync(path.join(process.env.RADIO_DATA, 'env', 'cuetest.json'),
    JSON.stringify({ fps: 10, rms: rms.toString('base64'), bass: '', high: '' }));
  const c = cuePoints('cuetest');
  assert.ok(c.cueIn > 1.7 && c.cueIn < 2.0, 'cueIn ' + c.cueIn);
  assert.ok(c.cueOut > 22 && c.cueOut < 22.5, 'cueOut ' + c.cueOut);
});
