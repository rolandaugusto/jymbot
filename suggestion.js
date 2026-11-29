const RECENT_DAYS = 14;
const RECENT_LIMIT = 10;
const MIN_RECENT = 7;
const FALLBACK_DAYS = 28;

function windowStartISO(now, days) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - (days - 1));
  return date.toISOString().slice(0, 10);
}

async function getSuggestion(db, userId, now, groups) {
  const groupFilter = groups.map(() => '?').join(', ');
  const recentRows = await db.all(
    `SELECT muscle_group FROM trainings
     WHERE user_id = ? AND trained_at >= ? AND muscle_group IN (${groupFilter})
     ORDER BY trained_at DESC, id DESC LIMIT ?`,
    [userId, windowStartISO(now, RECENT_DAYS), ...groups, RECENT_LIMIT]
  );

  const useRecent = recentRows.length >= MIN_RECENT;
  const rows = useRecent ? recentRows : await db.all(
    `SELECT muscle_group FROM trainings
     WHERE user_id = ? AND trained_at >= ? AND muscle_group IN (${groupFilter})`,
    [userId, windowStartISO(now, FALLBACK_DAYS), ...groups]
  );

  const counts = {};
  groups.forEach((g) => { counts[g] = 0; });
  rows.forEach((r) => { counts[r.muscle_group] += 1; });

  const minCount = Math.min(...groups.map((g) => counts[g]));
  const neglected = groups.filter((g) => counts[g] === minCount);
  return { mode: useRecent ? 'recent' : 'fallback', counts, neglected, logCount: rows.length };
}

module.exports = { getSuggestion, windowStartISO };
