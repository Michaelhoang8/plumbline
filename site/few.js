// What went wrong, and which checks to run when there isn't time for all of them.
export const strip = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');
export const clean = (m) => strip(m).split('\n')[0]
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{id}')
  .replace(/\/[a-z-]*(?=[a-z0-9]*\d)[a-z0-9]{10,}[a-z0-9-]*/gi, '/{slug}')
  .replace(/\/comments\/\d+/, '/comments/{id}')
  .replace(/[a-z0-9]{12,}/gi, '…');

// Name a miss by what actually went wrong: a crash first, then the check's own words.
export function causeOf(c) {
  const crash = (c.exchanges ?? []).find((x) => x.status >= 500);
  if (crash) return `${clean(crash.request)} crashes with a ${crash.status}`;
  const m = strip(c.messages[0] ?? '').replace(/^Error: /, '');
  if (/error body should look like/.test(m)) return 'Error messages come back in the wrong shape';
  const st = m.match(/^(\S+) (\S+) should return (\d+), got (\d+)/);
  if (st) return `${st[1]} ${clean(st[2])} answers ${st[4]} where the rules say ${st[3]}`;
  if (/^expect\(/.test(m)) {
    const lines = m.split('\n').map((l) => l.trim()).filter((l) => /^(Expected|Received)/.test(l));
    return clean(lines.join(', ').replace(/\s+/g, ' ')).slice(0, 110) || 'the check failed';
  }
  return clean(m);
}

// One entry for each different thing that's wrong with a build, with the checks that show it.
export function causes(report, name) {
  const groups = new Map();
  for (const [id, c] of Object.entries(report.matrix[name] ?? {})) {
    if (c.status === 'pass' || c.status === 'skipped') continue;
    const key = c.status === 'blocked' ? 'Couldn’t get started: ' + clean(c.messages[0]).replace(/^Error: setup: /, '') : causeOf(c);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
}

export const bugs = (report, names) => names.flatMap((b) => causes(report, b).map(([what, checks]) => ({ build: b, what, checks })));
const quick = (report, id) => Math.min(...Object.values(report.matrix).map((m) => m[id]?.ms ?? Infinity));

// Next is always the check that shows the most things nobody's seen yet. Ties go to the quicker one.
export function best(report, found) {
  const left = new Set(report.requirements.map((r) => r.id)), seen = new Set(), order = [];
  while (left.size) {
    let pick = null, most = -1, fast = Infinity;
    for (const id of left) {
      const n = found.reduce((s, b, i) => s + (!seen.has(i) && b.checks.includes(id)), 0), ms = quick(report, id);
      if (n > most || (n === most && ms < fast)) { pick = id; most = n; fast = ms; }
    }
    left.delete(pick); order.push(pick);
    found.forEach((b, i) => { if (b.checks.includes(pick)) seen.add(i); });
  }
  return order;
}

export const seen = (found, checks) => found.filter((b) => b.checks.some((id) => checks.includes(id))).length;

// How many you'd find, on average, picking n checks out of a hat.
export function hat(found, all, n) {
  let sum = 0;
  for (const b of found) { let miss = 1; for (let i = 0; i < n; i++) miss *= Math.max(0, all - b.checks.length - i) / (all - i); sum += 1 - miss; }
  return sum;
}

// Choose from three builds, then try the choice on the fourth. Nobody gets to look at the answers.
export function fair(report, names, n) {
  let got = 0, all = 0, luck = 0;
  for (const out of names) {
    const order = best(report, bugs(report, names.filter((x) => x !== out))).slice(0, n), there = bugs(report, [out]);
    got += seen(there, order); all += there.length; luck += hat(there, report.requirements.length, n);
  }
  return { got, all, luck };
}
