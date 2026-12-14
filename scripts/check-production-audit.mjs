#!/usr/bin/env node
// Strict production security gate; never bypass high/critical findings.
import { spawnSync } from 'node:child_process';
import { appendFile } from 'node:fs/promises';
import { evaluateProductionAudit } from '../utils/npm-audit-gate.mjs';

const run = spawnSync('npm', ['audit', '--omit=dev', '--audit-level=high', '--json'], {
  encoding: 'utf8', timeout: 120_000, maxBuffer: 32 * 1024 * 1024,
});
if (run.error || ![0, 1].includes(run.status)) {
  throw new Error('npm audit failed to run: ' + (run.error?.message || run.status));
}
let audit;
try { audit = JSON.parse(run.stdout); }
catch { throw new Error('npm audit did not return JSON; refusing to skip security checks'); }

const result = evaluateProductionAudit(audit);
const high = audit.metadata.vulnerabilities.high;
const critical = audit.metadata.vulnerabilities.critical;
const summary = [
  '### Production dependency security audit',
  '',
  `- npm audit: ${high} high and ${critical} critical package-level findings`,
  `- Gate: ${result.ok ? 'PASS' : 'FAIL'}`,
  ...result.advisories.map(advisory => `- Blocking advisory: ${advisory}`),
  ...(result.reason ? [`- Reason: ${result.reason}`] : []),
  '',
].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
}
console.log(summary);
if (!result.ok) process.exitCode = 1;
