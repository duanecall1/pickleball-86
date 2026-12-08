const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');
const PRD_PATH = path.join(REPO_ROOT, 'docs', 'PRD.md');
const LEGACY_INDEX_PATH = path.join(REPO_ROOT, 'legacy', 'index.html');
const ROOT_INDEX_PATH = path.join(REPO_ROOT, 'index.html');

function verifyPrdSpec() {
  assert.ok(fs.existsSync(PRD_PATH), 'Expected docs/PRD.md to exist');
  const prd = fs.readFileSync(PRD_PATH, 'utf8');

  const requiredPhrases = [
    'PICKLEBALL ’86 — DUANE’S PRACTICE COURT, v0.7',
    'Game / computer singles',
    'Warm-up / no rules',
    'Ball machine / target practice',
    '11–10 continues; 12–10 wins',
    'New game resets to 0–0 with you serving',
    'Friendly',
    'Club',
    'Competitive',
    '0.8 meters',
    'Repeat easy feed',
    '390×740',
    '360×600',
  ];

  for (const phrase of requiredPhrases) {
    assert.ok(
      prd.includes(phrase),
      `Expected docs/PRD.md to contain: "${phrase}"`
    );
  }
}

function verifyPrototypeMarkupIfPresent() {
  const candidate = fs.existsSync(LEGACY_INDEX_PATH)
    ? LEGACY_INDEX_PATH
    : fs.existsSync(ROOT_INDEX_PATH)
      ? ROOT_INDEX_PATH
      : null;

  if (!candidate) {
    return;
  }

  // The prototype labels modes with ' · ' while the PRD uses ' / '; accept either.
  const content = fs.readFileSync(candidate, 'utf8').replace(/ · /g, ' / ');
  for (const token of [
    'Game / computer singles',
    'Warm-up / no rules',
    'Ball machine / target practice',
    'Repeat easy feed',
  ]) {
    assert.ok(
      content.includes(token),
      `Expected ${path.relative(REPO_ROOT, candidate)} to include "${token}"`
    );
  }
}

function main() {
  verifyPrdSpec();
  verifyPrototypeMarkupIfPresent();
  console.log("Pickleball '86 v0.7 smoke check passed against docs/PRD.md.");
}

main();
