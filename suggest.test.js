const test = require('node:test');
const assert = require('node:assert');
const { rankMuscleGroups, formatSuggestion } = require('./suggest');

const GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core']; // as in SUGGESTABLE_GROUPS
const TODAY = '2026-12-23';

const toLogs = (pairs) =>
  pairs.map(([date, group]) => ({ trained_at: date, muscle_group: group }));
const names = (result) => result.ranking.map((e) => e.group);

// Modelled on a real export: regular training, one long break in October,
// Cardio (not suggestable) logged once.
const HISTORY = toLogs([
  ['2026-10-12', 'Arms'], ['2026-10-13', 'Core'], ['2026-10-14', 'Cardio'],
  ['2026-10-16', 'Shoulders'], ['2026-11-09', 'Core'], ['2026-11-10', 'Shoulders'],
  ['2026-11-11', 'Arms'], ['2026-11-12', 'Legs'], ['2026-11-16', 'Back'],
  ['2026-11-20', 'Chest'], ['2026-11-23', 'Shoulders'], ['2026-11-24', 'Arms'],
  ['2026-11-26', 'Legs'], ['2026-11-27', 'Chest'], ['2026-11-30', 'Core'],
  ['2026-12-01', 'Back'], ['2026-12-02', 'Core'], ['2026-12-04', 'Legs'],
  ['2026-12-07', 'Shoulders'], ['2026-12-08', 'Core'], ['2026-12-09', 'Arms'],
  ['2026-12-11', 'Core'], ['2026-12-14', 'Chest'], ['2026-12-15', 'Core'],
  ['2026-12-17', 'Back'], ['2026-12-19', 'Legs'], ['2026-12-21', 'Shoulders'],
  ['2026-12-22', 'Core'],
]);

test('consistent user: last 30 days, longest ago first', () => {
  const result = rankMuscleGroups(HISTORY, GROUPS, TODAY);
  assert.strictEqual(result.basis, 'month');
  assert.strictEqual(result.logCount, 17); // 24 Nov onwards
  assert.deepStrictEqual(names(result), [
    'Arms', 'Chest', 'Back', 'Legs', 'Shoulders', 'Core',
  ]);
});

test('recency beats frequency', () => {
  const logs = toLogs([
    ['2026-12-14', 'Chest'], ['2026-12-15', 'Chest'], ['2026-12-16', 'Chest'],
    ['2026-12-17', 'Back'], ['2026-12-18', 'Legs'], ['2026-12-20', 'Arms'],
    ['2026-12-22', 'Core'],
  ]);
  const result = rankMuscleGroups(logs, GROUPS, TODAY);
  // Shoulders was never logged, so it comes even before Chest
  assert.deepStrictEqual(names(result), ['Shoulders', 'Chest', 'Back', 'Legs', 'Arms', 'Core']);
  assert.strictEqual(result.ranking[1].count, 3);
});

test('log order does not matter', () => {
  assert.deepStrictEqual(
    rankMuscleGroups([...HISTORY].reverse(), GROUPS, TODAY),
    rankMuscleGroups(HISTORY, GROUPS, TODAY)
  );
});

test('a break is more than 3 full days off, counted up to today', () => {
  // Last log is 22 Dec: 26 Dec leaves 3 days off, 27 Dec leaves 4
  assert.strictEqual(rankMuscleGroups(HISTORY, GROUPS, '2026-12-26').basis, 'month');
  assert.strictEqual(rankMuscleGroups(HISTORY, GROUPS, '2026-12-27').basis, 'recent');
});

test('a break inside the month falls back to the last 14 logs', () => {
  const logs = HISTORY.filter((l) => l.trained_at < '2026-12-07' || l.trained_at > '2026-12-11');
  const result = rankMuscleGroups(logs, GROUPS, TODAY);
  assert.strictEqual(result.basis, 'recent');
  assert.strictEqual(result.logCount, 14);
});

test('a group not trained within the month still ranks as most overdue', () => {
  const logs = HISTORY.filter((l) => l.muscle_group !== 'Arms' || l.trained_at < '2026-11-20');
  const result = rankMuscleGroups(logs, GROUPS, TODAY);
  assert.strictEqual(result.basis, 'month');
  assert.deepStrictEqual(result.ranking[0], { group: 'Arms', daysAgo: 42, count: 0 });
});

test('unsuggestable groups are not ranked but bridge a break', () => {
  const today = '2026-12-27';
  const logs = HISTORY.concat(toLogs([['2026-12-25', 'Cardio']]));
  const result = rankMuscleGroups(logs, GROUPS, today);
  assert.strictEqual(result.basis, 'month');
  assert.ok(!names(result).includes('Cardio'));
});

test('little data: untried groups first, then longest ago', () => {
  const logs = toLogs([['2026-12-20', 'Chest'], ['2026-12-22', 'Back']]);
  const result = rankMuscleGroups(logs, GROUPS, TODAY);
  assert.strictEqual(result.basis, 'sparse');
  assert.deepStrictEqual(names(result), [
    'Legs', 'Shoulders', 'Arms', 'Core', 'Chest', 'Back',
  ]);
});

test('no data: friendly message', () => {
  assert.match(formatSuggestion(rankMuscleGroups([], GROUPS, TODAY)), /No muscle groups logged yet/);
});

test('message shows the top 3, the basis and the ages', () => {
  const text = formatSuggestion(rankMuscleGroups(HISTORY, GROUPS, TODAY));
  assert.match(text, /^💡 Suggested: Arms, Chest, Back\n/);
  assert.match(text, /Based on the last 30 days \(17 logs\)/);
  assert.match(text, /1\. Arms: 14 days ago \(2x\)/);
  assert.match(text, /6\. Core: yesterday \(6x\)/);
});
