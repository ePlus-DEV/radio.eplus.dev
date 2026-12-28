import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(
  new URL('../.github/workflows/pr-preview-pages.yml', import.meta.url),
  'utf8',
);

test('PR Preview triggers on pull_request, not the restricted pull_request_target', () => {
  // GitHub restricts pull_request_target on public repositories by default,
  // which broke every preview with startup_failure in December 2026.
  assert.match(workflow, /^on:\n {2}pull_request:$/m);
  assert.doesNotMatch(workflow, /^ {2}pull_request_target:$/m);
  assert.match(workflow, /branches: \[staging\]/);
});

test('PR Preview only runs for same-repository, non-Dependabot PRs', () => {
  // Fork and Dependabot pull_request runs receive no secrets and a
  // read-only token, so comment/publish/cleanup could never succeed.
  assert.match(workflow, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(workflow, /!startsWith\(github\.event\.pull_request\.head\.ref, 'dependabot\/'\)/);
});

test('PR Preview build job stays secret-free', () => {
  const build = workflow.slice(workflow.indexOf('\n  build:'));
  const buildJob = build.slice(0, build.indexOf('\n  publish:'));
  assert.doesNotMatch(buildJob, /secrets\./);
  assert.match(buildJob, /persist-credentials: false/);
});
