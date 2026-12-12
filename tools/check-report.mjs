// check-report.mjs - fail CI if the harness, not a backend, went wrong:
// every backend in subjects.json must have answered, every requirement must have
// run against each, and the browser checks must have run.
import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync('site/data/report.json', 'utf8'));
const want = JSON.parse(fs.readFileSync('subjects.json', 'utf8')).backends.map((b) => b.name);
const problems = [];
for (const b of want) {
  const cells = r.matrix[b];
  if (!cells) { problems.push(`${b}: no results (did it start?)`); continue; }
  if (Object.keys(cells).length !== r.requirements.length) problems.push(`${b}: ${Object.keys(cells).length} of ${r.requirements.length} requirements ran`);
  const reachable = Object.values(cells).some((c) => c.status === 'pass');
  if (!reachable) problems.push(`${b}: every check failed, so the server was probably not reachable`);
}
if (r.e2e.length === 0) problems.push('no browser checks ran');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: ${want.length} backends × ${r.requirements.length} requirements, ${r.e2e.length} browser checks`);
