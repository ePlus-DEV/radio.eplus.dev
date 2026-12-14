import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateProductionAudit } from '../utils/npm-audit-gate.mjs';

function report(vulnerabilities) {
  const issues = Object.values(vulnerabilities);
  return { metadata: { vulnerabilities: {
    high: issues.filter(v => v.severity === 'high').length,
    critical: issues.filter(v => v.severity === 'critical').length,
  } }, vulnerabilities };
}
const advisory = (name, severity) => ({ name, severity, url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc' });
test('clean and moderate-only reports pass', () => {
  assert.equal(evaluateProductionAudit(report({})).ok, true);
  assert.equal(evaluateProductionAudit(report({ x: { severity: 'moderate', via: [advisory('x','moderate')] } })).ok, true);
});
test('all high and critical findings block, including transitive findings', () => {
  const result = evaluateProductionAudit(report({
    'cross-spawn': { severity: 'critical', via: [advisory('cross-spawn','critical')] },
    nuxt: { severity: 'high', via: ['cross-spawn'] },
  }));
  assert.equal(result.ok, false);
  assert.equal(result.affectedPackages, 2);
  assert.match(result.reason, /cross-spawn \(critical\)/);
  assert.equal(result.advisories.length, 1);
});
test('withdrawn picomatch advisory is not a permanent exception if reported again', () => {
  const result = evaluateProductionAudit(report({ picomatch: { severity:'high', via:[
    { name:'picomatch',severity:'high',url:'https://github.com/advisories/GHSA-fc5q-39xc-vjpf' }
  ] } }));
  assert.equal(result.ok,false);
});
test('malformed responses and mismatched severity counts fail closed', () => {
  assert.throws(() => evaluateProductionAudit({error:{code:'EAI_AGAIN'}}));
  assert.throws(() => evaluateProductionAudit(report({nuxt:{severity:'high',via:['missing']}})), /Missing/);
  const wrong = report({ x:{severity:'high',via:[advisory('x','high')]} });
  wrong.metadata.vulnerabilities.high=0; wrong.metadata.vulnerabilities.critical=1;
  assert.throws(() => evaluateProductionAudit(wrong), /do not match/);
  const invalid=report({}); invalid.metadata.vulnerabilities.high=null;
  assert.throws(() => evaluateProductionAudit(invalid), /invalid/);
});
