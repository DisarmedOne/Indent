const test = require('node:test');
const assert = require('node:assert');
const L = require('./learn');
const { explain } = require('./explain');

test('recommend suits goals and experience', () => {
  assert.equal(L.recommend(['web'], 'little')[0].id, 'javascript');
  assert.equal(L.recommend(['data'], 'none')[0].id, 'python');
  assert.equal(L.recommend(['games'], 'comfortable')[0].id, 'cpp');
  assert.equal(L.recommend(['games'], 'none')[0].id, 'csharp');
  assert.equal(L.recommend([], 'none')[0].id, 'python');
  assert.equal(L.recommend(['web']).length, 5);
});

test('placement stops after two misses and starts at the first miss', () => {
  const qs = [{ unit: 'a' }, { unit: 'b' }, { unit: 'b' }, { unit: 'c' }];
  const units = ['a', 'b', 'c', 'd'];
  assert.equal(L.placementNext(qs, []), 0);
  assert.equal(L.placementNext(qs, [{ right: false }, { right: false }]), null);
  assert.equal(L.placementResult(qs, [{ right: true }, { right: false }, { right: false }], units), 1);
  assert.equal(L.placementResult(qs, [{ right: false }, { right: false }], units), 0);
  assert.equal(L.placementResult(qs, qs.map(() => ({ right: true })), units), 2);
});

test('xp rewards first tries and charges for hints', () => {
  assert.equal(L.stepXp('code', { firstTry: true }), 40);
  assert.equal(L.stepXp('code', {}), 30);
  assert.ok(L.stepXp('code', { hints: 2 }) < 30);
  assert.equal(L.stepXp('code', { solution: true }), 5);
  assert.equal(L.stepXp('read', {}), 0);
  assert.ok(L.stepXp('code', { hints: 20 }) > 0);
});

test('mastery grows with success, drops on a miss and fades over time', () => {
  const now = Date.now();
  let s = L.practise(undefined, true, now);
  const first = s.m;
  s = L.practise(s, true, now);
  assert.ok(s.m > first);
  const missed = L.practise(s, false, now);
  assert.ok(missed.m < s.m);
  assert.ok(L.current(s, now + 30 * L.DAY) < s.m);
  // More practice fades more slowly.
  const strong = [1, 2, 3, 4, 5].reduce((st) => L.practise(st, true, now), undefined);
  assert.ok(L.current(strong, now + 10 * L.DAY) / strong.m > L.current(s, now + 10 * L.DAY) / s.m);
});

test('daily challenge is stable for a day', () => {
  const cands = [{ id: 1, concepts: ['a'] }, { id: 2, concepts: ['b'] }, { id: 3, concepts: ['c'] }];
  const st = () => 0.5;
  assert.equal(L.dailyChallenge('2026-11-28', cands, st), L.dailyChallenge('2026-11-28', cands, st));
  assert.equal(L.dailyChallenge('2026-11-28', [], st), null);
});

test('first difference finds the line and kind', () => {
  assert.deepEqual(L.firstDifference('a\nb', 'a\nc'), { kind: 'line', line: 2, col: 1, expected: 'b', got: 'c', caseOnly: false, spaceOnly: false });
  assert.equal(L.firstDifference('Hello', 'hello').caseOnly, true);
  assert.equal(L.firstDifference('a\nb', 'a').kind, 'missing');
  assert.equal(L.firstDifference('a', 'a\nb').kind, 'extra');
  assert.equal(L.firstDifference('a', '').kind, 'empty');
  assert.equal(L.firstDifference('a\n', 'a'), null);
});

test('errors are explained in plain words', () => {
  assert.equal(explain('python', { message: "NameError: name 'pritn' is not defined" }).title, 'Unknown name: pritn');
  assert.equal(explain('python', { message: "ValueError: invalid literal for int() with base 10: 'abc'" }).title, 'Not a whole number');
  assert.equal(explain('csharp', { message: 'main.cs(3,14): error CS1002: ; expected' }).title, 'Missing semicolon');
  assert.equal(explain('cpp', { message: "main.cpp:3:5: error: 'cout' was not declared in this scope; did you mean 'std::cout'?" }).title, 'Missing std::');
  assert.equal(explain('javascript', { message: 'TypeError: Assignment to constant variable.' }).title, 'Changing a const');
  assert.equal(explain('python', { kind: 'timeout', message: 'x' }).title, 'Ran too long');
  assert.equal(explain('python', { message: 'Something odd' }), null);
});
