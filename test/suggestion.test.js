const test = require('node:test');
const assert = require('node:assert/strict');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const { getSuggestion } = require('../suggestion');

const groups = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];
const now = new Date('2025-01-03T23:59:59Z');

async function withDb(fn) {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  try {
    await db.exec(`
      CREATE TABLE trainings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        muscle_group TEXT NOT NULL,
        note TEXT,
        trained_at TEXT NOT NULL,
        UNIQUE (user_id, trained_at)
      )
    `);
    await fn(db);
  } finally {
    await db.close();
  }
}

async function add(db, daysAgo, muscleGroup, userId = 1) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  await db.run(
    'INSERT INTO trainings (user_id, muscle_group, trained_at) VALUES (?, ?, ?)',
    [userId, muscleGroup, date.toISOString().slice(0, 10)]
  );
}

test('13 days ago is included in the 2-week window; 14 days ago is not', async () => {
  await withDb(async (db) => {
    for (let day = 0; day < 6; day++) await add(db, day, 'Chest');
    await add(db, 13, 'Back');
    await add(db, 14, 'Legs');

    const result = await getSuggestion(db, 1, now, groups);
    assert.deepEqual(result, {
      mode: 'recent',
      logCount: 7,
      counts: { Chest: 6, Back: 1, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 },
      neglected: ['Legs', 'Shoulders', 'Arms', 'Core'],
    });
  });
});

test('six recent entries trigger fallback, including 27 but not 28 days ago', async () => {
  await withDb(async (db) => {
    for (let day = 0; day < 6; day++) await add(db, day, 'Chest');
    await add(db, 14, 'Back');
    await add(db, 27, 'Legs');
    await add(db, 28, 'Shoulders');
    await add(db, 0, 'Arms', 2);

    const result = await getSuggestion(db, 1, now, groups);
    assert.deepEqual(result, {
      mode: 'fallback',
      logCount: 8,
      counts: { Chest: 6, Back: 1, Legs: 1, Shoulders: 0, Arms: 0, Core: 0 },
      neglected: ['Shoulders', 'Arms', 'Core'],
    });
  });
});

test('only the newest 10 eligible entries count, regardless of insertion order', async () => {
  await withDb(async (db) => {
    await add(db, 0, 'Cardio');
    await add(db, 1, 'Full Body');
    for (let day = 2; day < 7; day++) await add(db, day, 'Chest');
    await add(db, 12, 'Back');
    for (let day = 7; day < 12; day++) await add(db, day, 'Chest');
    await add(db, 13, 'Back');

    const result = await getSuggestion(db, 1, now, groups);
    assert.deepEqual(result, {
      mode: 'recent',
      logCount: 10,
      counts: { Chest: 10, Back: 0, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 },
      neglected: ['Back', 'Legs', 'Shoulders', 'Arms', 'Core'],
    });
  });
});

test('Cardio and Full Body do not count toward the minimum or fallback', async () => {
  await withDb(async (db) => {
    for (let day = 0; day < 6; day++) await add(db, day, 'Chest');
    await add(db, 6, 'Cardio');
    await add(db, 7, 'Full Body');
    await add(db, 20, 'Back');

    const result = await getSuggestion(db, 1, now, groups);
    assert.deepEqual(result, {
      mode: 'fallback',
      logCount: 7,
      counts: { Chest: 6, Back: 1, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 },
      neglected: ['Legs', 'Shoulders', 'Arms', 'Core'],
    });
  });
});

test('fallback counts all eligible entries, not just 10', async () => {
  await withDb(async (db) => {
    for (let day = 0; day < 6; day++) await add(db, day, 'Chest');
    for (let day = 14; day < 26; day++) await add(db, day, 'Back');

    const result = await getSuggestion(db, 1, now, groups);
    assert.deepEqual(result, {
      mode: 'fallback',
      logCount: 18,
      counts: { Chest: 6, Back: 12, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 },
      neglected: ['Legs', 'Shoulders', 'Arms', 'Core'],
    });
  });
});

test('no data suggests all groups with zero counts', async () => {
  await withDb(async (db) => {
    const result = await getSuggestion(db, 1, now, groups);
    assert.deepEqual(result, {
      mode: 'fallback',
      logCount: 0,
      counts: { Chest: 0, Back: 0, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 },
      neglected: groups,
    });
  });
});
