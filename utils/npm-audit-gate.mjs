// Fail closed on registry errors, malformed reports and all high/critical findings.
// The historic GHSA-fc5q-39xc-vjpf exception was removed after GitHub withdrew
// the advisory on 2026-11-18. No advisory/package allowlist remains.
const isBlocking = severity => severity === 'high' || severity === 'critical';
const validSeverity = severity => ['info', 'low', 'moderate', 'high', 'critical'].includes(severity);

export function evaluateProductionAudit(audit) {
  if (!audit || typeof audit !== 'object' || audit.error
    || !audit.metadata?.vulnerabilities
    || !audit.vulnerabilities || typeof audit.vulnerabilities !== 'object'
    || Array.isArray(audit.vulnerabilities)) {
    throw new Error('npm audit response is unavailable or invalid; security gate fails closed');
  }
  const { high, critical } = audit.metadata.vulnerabilities;
  if (!Number.isSafeInteger(high) || !Number.isSafeInteger(critical) || high < 0 || critical < 0) {
    throw new Error('npm audit high/critical counts are invalid');
  }
  const entries = Object.entries(audit.vulnerabilities);
  for (const [name, issue] of entries) {
    if (!issue || !validSeverity(issue.severity) || !Array.isArray(issue.via) || !issue.via.length) {
      throw new Error('Malformed npm audit finding: ' + name);
    }
    for (const via of issue.via) {
      if (typeof via === 'string') {
        if (!Object.hasOwn(audit.vulnerabilities, via)) throw new Error('Missing npm audit dependency: ' + via);
      } else if (!via || typeof via.name !== 'string' || !validSeverity(via.severity) || typeof via.url !== 'string') {
        throw new Error('Malformed npm audit advisory: ' + name);
      }
    }
  }
  const blockers = entries.filter(([, issue]) => isBlocking(issue.severity));
  if (blockers.filter(([, issue]) => issue.severity === 'high').length !== high
    || blockers.filter(([, issue]) => issue.severity === 'critical').length !== critical) {
    throw new Error('npm audit high/critical counts do not match its vulnerability graph');
  }
  const advisories = [...new Set(entries.flatMap(([, issue]) => issue.via
    .filter(via => typeof via !== 'string' && isBlocking(via.severity))
    .map(via => via.name + ': ' + via.url)))];
  if (!blockers.length && !advisories.length) return { ok: true, affectedPackages: 0, advisories: [] };
  return { ok: false, affectedPackages: blockers.length, advisories,
    reason: 'High/critical security advisories require remediation: ' + blockers.map(([name, issue]) => name + ' (' + issue.severity + ')').join(', ') };
}
