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
  const breakdown = groups
    .slice()
    .sort((a, b) => counts[a] - counts[b])
    .map((g) => `${g}: ${counts[g]}`)
    .join('\n');

  const context = useRecent
    ? `Based on your last ${rows.length} logs (past 2 weeks):`
    : `Not enough logs in the past 2 weeks, so using the past 4 weeks (${rows.length} logs):`;
  return `💡 Suggested: ${neglected.join(', ')}\n\n${context}\n${breakdown}`;
}

module.exports = { getSuggestion, windowStartISO };
