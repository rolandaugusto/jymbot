// Pure suggestion logic for /suggest: no bot or database access, so it can be
// unit tested with mock data.

const WINDOW_DAYS = 30; // history considered when the user logs consistently
const MAX_REST_DAYS = 3; // more full days off than this in a row is a "break"
const MIN_LOGS = 7; // below this there is too little data for a real ranking
const FALLBACK_LOGS = 14; // logs considered when there was a recent break
const TOP_COUNT = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days between two 'YYYY-MM-DD' dates
function daysBetween(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

// True if no break longer than MAX_REST_DAYS touches the last WINDOW_DAYS,
// including the time between the latest log and today. Expects oldest first.
function isConsistent(logs, today) {
  const dates = logs.map((l) => l.trained_at).concat(today);
  return dates.every((date, i) => {
    if (i === 0 || daysBetween(date, today) >= WINDOW_DAYS) return true;
    return daysBetween(dates[i - 1], date) - 1 <= MAX_REST_DAYS;
  });
}

// Ranks muscle groups, the one trained longest ago first and never logged
// groups before that.
//
// logs: [{ muscle_group, trained_at: 'YYYY-MM-DD' }] in any order. Logs of
// groups not in `groups` (e.g. Cardio) only count as training days when
// looking for breaks.
// Returns { basis, logCount, ranking: [{ group, daysAgo, count }] } where
// - basis is 'empty' | 'sparse' | 'month' | 'recent'
// - count is the number of sessions within the logs the basis covers
// - daysAgo is null for groups that were never logged
function rankMuscleGroups(logs, groups, today) {
  const allSorted = [...logs].sort((a, b) => a.trained_at.localeCompare(b.trained_at));
  const sorted = allSorted.filter((l) => groups.includes(l.muscle_group));

  let basis;
  let considered;
  if (sorted.length < MIN_LOGS) {
    basis = sorted.length === 0 ? 'empty' : 'sparse';
    considered = sorted;
  } else if (isConsistent(allSorted, today)) {
    basis = 'month';
    considered = sorted.filter((l) => daysBetween(l.trained_at, today) < WINDOW_DAYS);
  } else {
    basis = 'recent';
    considered = sorted.slice(-FALLBACK_LOGS);
  }

  // The last session is looked up in the full history, so a group that dropped
  // out of the considered logs still ranks as the most overdue.
  const lastTrained = new Map(sorted.map((l) => [l.muscle_group, l.trained_at]));
  const age = (e) => (e.daysAgo === null ? Number.MAX_SAFE_INTEGER : e.daysAgo);
  const ranking = groups
    .map((group) => ({
      group,
      daysAgo: lastTrained.has(group) ? daysBetween(lastTrained.get(group), today) : null,
      count: considered.filter((l) => l.muscle_group === group).length,
    }))
    .sort((a, b) => age(b) - age(a));

  return { basis, logCount: considered.length, ranking };
}

function describeAge(daysAgo) {
  if (daysAgo === null) return 'never logged';
  if (daysAgo <= 0) return 'today';
  return daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;
}

function formatSuggestion({ basis, logCount, ranking }) {
  if (basis === 'empty') {
    return 'No muscle groups logged yet, so anything goes! 💪 Use /log to add your first one.';
  }

  const top = ranking.slice(0, TOP_COUNT).map((e) => e.group).join(', ');
  const logsText = `${logCount} ${logCount === 1 ? 'log' : 'logs'}`;
  const basisText = {
    sparse: `Only ${logsText} so far, so this is a rough suggestion`,
    month: `Based on the last ${WINDOW_DAYS} days (${logsText})`,
    recent: `Based on your last ${logsText}`,
  }[basis];
  const lines = ranking.map((e, i) => {
    const count = e.count > 0 ? ` (${e.count}x)` : '';
    return `${i + 1}. ${e.group}: ${describeAge(e.daysAgo)}${count}`;
  });

  return `💡 Suggested: ${top}\n\n${basisText}, longest ago first:\n${lines.join('\n')}`;
}

module.exports = { rankMuscleGroups, formatSuggestion };
