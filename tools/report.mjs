// report.mjs - turn Playwright's JSON results into the console's data.
//
//   node tools/report.mjs [results/raw.json] [site/data]
//
// For every requirement (the ID that starts each test title) and every backend,
// it records pass / fail / flaky (mixed results across repeated runs), the failure
// messages, and the HTTP exchanges from a failing run as evidence. Tokens are redacted.
import fs from 'node:fs';
import path from 'node:path';

const [rawPath = 'results/raw.json', outDir = 'site/data'] = process.argv.slice(2);
const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
const subjects = JSON.parse(fs.readFileSync('subjects.json', 'utf8'));
fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });

const stripAnsi = (s) => String(s ?? '').replace(/\x1b\[[0-9;]*m/g, '');
const redact = (v) => JSON.parse(JSON.stringify(v ?? null).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, 'eyJ…(token)'));

function* specs(suite, file = suite.file) {
  for (const s of suite.specs ?? []) yield { ...s, file: s.file ?? file };
  for (const c of suite.suites ?? []) yield* specs(c, c.file ?? file);
}

/** The human-readable lines of an assertion failure, without stack traces or code frames. */
function messages(errors) {
  const out = [];
  for (const e of errors ?? []) {
    const lines = stripAnsi(e.message).split('\n');
    const head = lines[0].replace(/^Error:\s*/, '');
    const detail = lines.filter((l) => /^\s*(Expected|Received)/.test(l) || /^\s*\+\s+"/.test(l)).map((l) => l.trim()).slice(0, 6);
    out.push([head, ...detail].join('\n'));
  }
  return [...new Set(out)].slice(0, 6);
}

function readAttachment(result, name) {
  const a = (result.attachments ?? []).find((x) => x.name === name);
  if (!a) return null;
  try {
    if (a.body) return JSON.parse(Buffer.from(a.body, 'base64').toString('utf8'));
    if (a.path && fs.existsSync(a.path)) return JSON.parse(fs.readFileSync(a.path, 'utf8'));
  } catch { /* not JSON */ }
  return null;
}

function trimExchange(x) {
  const body = JSON.stringify(x.body);
  return redact({
    request: `${x.method} /${x.path}`,
    requestBody: x.requestBody,
    status: x.status,
    contentType: x.headers?.['content-type'],
    body: body && body.length > 1400 ? body.slice(0, 1400) + '…' : x.body,
  });
}

const requirements = new Map();
const matrix = {};
const e2e = [];

// Gather every run of each (project, requirement): with --repeat-each, Playwright
// lists each repetition as its own test, so results are pooled before judging.
const pooled = new Map();
for (const suite of raw.suites) {
  for (const spec of specs(suite)) {
    const m = spec.title.match(/^([A-Z0-9]+-\d+)\s+(.*)$/);
    if (!m) continue;
    const [, id, title] = m;
    const area = path.basename(spec.file ?? '').replace(/\.spec\.ts$/, '');
    for (const t of spec.tests) {
      const where = (t.annotations ?? []).find((a) => a.type === 'spec')?.description ?? '';
      if (!requirements.has(id)) requirements.set(id, { id, title, area, spec: where, kind: t.projectName.split(':')[0] });
      const key = `${t.projectName}\u0000${id}`;
      if (!pooled.has(key)) pooled.set(key, { project: t.projectName, id, title, spec: where, results: [] });
      pooled.get(key).results.push(...t.results);
    }
  }
}

for (const { project, id, title, spec: where, results } of pooled.values()) {
  const runs = results.filter((r) => r.status !== 'skipped');
  const passes = runs.filter((r) => r.status === 'passed').length;
  const failing = runs.find((r) => r.status !== 'passed');
  let status = runs.length === 0 ? 'skipped' : passes === runs.length ? 'pass' : passes === 0 ? 'fail' : 'flaky';
  // A check whose own setup (registering a user, creating an article) failed every time never got to test
  // its requirement: it is blocked by another finding, not a failure of its own.
  const setupOnly = passes === 0 && runs.length > 0 && runs.every((r) => (r.errors?.[0]?.message ?? '').includes('setup: '));
  if (setupOnly) status = 'blocked';
  const cell = {
    status, runs: runs.length, passes,
    ms: Math.round(runs.reduce((s, r) => s + r.duration, 0) / Math.max(1, runs.length)),
    messages: failing ? messages(failing.errors) : [],
    exchanges: failing ? (readAttachment(failing, 'exchanges.json') ?? []).map(trimExchange).slice(-4) : [],
  };
  if (project.startsWith('api:')) {
    (matrix[project.slice(4)] ??= {})[id] = cell;
  } else {
    const shot = failing?.attachments?.find((a) => a.name === 'screenshot' && a.path && fs.existsSync(a.path));
    let screenshot = null;
    if (shot) {
      screenshot = `shots/${id}.png`;
      fs.copyFileSync(shot.path, path.join(outDir, screenshot));
    }
    const axe = readAttachment(failing ?? runs[0] ?? {}, 'axe.json');
    e2e.push({ id, title, spec: where, ...cell, screenshot, axe });
  }
}
e2e.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));

const reqs = [...requirements.values()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
const apiReqs = reqs.filter((r) => r.kind === 'api');
const backends = subjects.backends.filter((b) => matrix[b.name]).map((b) => {
  const cells = Object.values(matrix[b.name]);
  return { ...b, passed: cells.filter((c) => c.status === 'pass').length, failed: cells.filter((c) => c.status === 'fail').length,
    flaky: cells.filter((c) => c.status === 'flaky').length, blocked: cells.filter((c) => c.status === 'blocked').length, total: cells.length };
});

const doc = {
  generated: new Date().toISOString(),
  playwright: raw.config?.version,
  repeats: Math.max(1, ...Object.values(matrix).flatMap((m) => Object.values(m).map((c) => c.runs))),
  subjects: { ...subjects, backends },
  requirements: apiReqs,
  matrix,
  e2e,
  stats: {
    requirements: apiReqs.length,
    backends: backends.length,
    checks: backends.reduce((s, b) => s + b.total, 0),
    failed: backends.reduce((s, b) => s + b.failed, 0),
    flaky: backends.reduce((s, b) => s + b.flaky, 0),
    blocked: backends.reduce((s, b) => s + b.blocked, 0),
    e2e: e2e.length,
    e2ePassed: e2e.filter((x) => x.status === 'pass').length,
    seconds: Math.round((raw.stats?.duration ?? 0) / 1000),
  },
};
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(doc));
console.log(`report: ${doc.stats.requirements} requirements × ${doc.stats.backends} backends, ${doc.stats.failed} failing, ${doc.stats.flaky} flaky; ${doc.stats.e2ePassed}/${doc.stats.e2e} browser checks passing`);
