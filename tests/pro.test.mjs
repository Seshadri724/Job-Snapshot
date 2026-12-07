import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditPostingClarity,
  buildMarkdown,
  buildNotebookLmBundle,
  buildSafeFilename,
  buildSkillGraph,
  buildVaultCsv,
  detectKeySignals,
  escapeCsvField,
  sanitizeSegment,
  splitRequirements,
} from '../lib/local-intelligence.js';

test('sanitizeSegment prevents path traversal and Windows reserved names', () => {
  assert.equal(sanitizeSegment('../../Evil:Corp?*', 'Fallback'), 'EvilCorp');
  assert.equal(sanitizeSegment('CON', 'Fallback'), 'Fallback');
  assert.equal(sanitizeSegment('LPT1', 'Fallback'), 'Fallback');
  assert.equal(sanitizeSegment('Café  Labs', 'Fallback'), 'Cafe-Labs');
  assert.equal(buildSafeFilename('DeepMind', 'Staff Research Engineer', 'docx'), 'DeepMind_Staff-Research-Engineer.docx');
});

test('auditPostingClarity scores transparent vs vague postings accurately', () => {
  const transparent = auditPostingClarity({
    role: 'Staff Engineer',
    description: 'Build distributed systems with clear ownership. '.repeat(25),
    metadata: { salary: '$220,000 - $260,000', workplaceType: 'Hybrid' },
  });
  assert.ok(transparent.score >= 90);
  assert.equal(transparent.grade, 'High Clarity');

  const vague = auditPostingClarity({
    role: 'Ninja',
    description: 'Looking for a rockstar ninja who can wear many hats.',
    metadata: {},
  });
  assert.ok(vague.score < 60);
  assert.equal(vague.grade, 'Low Clarity');
});

test('splitRequirements separates Must-Have and Nice-to-Have bullets', () => {
  const jd = [
    '### Requirements',
    '- 5+ years of production TypeScript and React experience',
    '- Deep knowledge of PostgreSQL query tuning',
    '### Nice to Have',
    '- Experience with Rust or WebAssembly pipelines',
  ].join('\n');

  const split = splitRequirements(jd);
  assert.equal(split.mustHave.length, 2);
  assert.equal(split.niceToHave.length, 1);
  assert.match(split.niceToHave[0], /Rust/);
});

test('buildMarkdown supports Obsidian YAML frontmatter and Interview Prep Dossier', () => {
  const md = buildMarkdown(
    {
      company: 'Anthropic',
      role: 'Staff Frontend Architect',
      sourceBoard: 'Greenhouse',
      url: 'https://boards.greenhouse.io/anthropic/jobs/12345',
      timestamp: '2026-12-05T11:00:00.000Z',
      description: 'Build reliable TypeScript and React interfaces for AI safety tools.',
      metadata: { workplaceType: 'Hybrid', salary: '$240,000 - $300,000' },
    },
    { obsidianYaml: true, includePrepDossier: true }
  );

  assert.match(md, /^---\ncompany: "Anthropic"/);
  assert.match(md, /## Interview Prep & Signal Dossier/);
  assert.match(md, /Tailored Interview Prep Prompts/);
});

test('buildSkillGraph, buildVaultCsv (formula-safe), and buildNotebookLmBundle work end-to-end', () => {
  const jobs = [
    {
      company: '=FormulaCorp',
      role: 'Staff Engineer',
      url: 'https://www.linkedin.com/jobs/view/1/',
      timestamp: '2026-12-05T10:00:00Z',
      description: 'TypeScript, React, Kubernetes, AWS distributed systems.',
      metadata: { workplaceType: 'Remote', salary: '$200K' },
    },
    {
      company: 'Beta Labs',
      role: 'Principal Engineer',
      url: 'https://www.linkedin.com/jobs/view/2/',
      timestamp: '2026-12-05T11:00:00Z',
      description: 'TypeScript, Python, Kubernetes, PyTorch LLM pipelines.',
      metadata: { workplaceType: 'Hybrid', salary: '$250K' },
    },
  ];

  const graph = buildSkillGraph(jobs);
  assert.equal(graph[0].term, 'Kubernetes');
  assert.equal(graph[0].percent, 100);
  assert.equal(graph[1].term, 'TypeScript');
  assert.equal(graph[1].percent, 100);

  assert.equal(escapeCsvField('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  const csv = buildVaultCsv(jobs);
  assert.match(csv, /'=FormulaCorp/);

  const nlm = buildNotebookLmBundle(jobs);
  assert.match(nlm, /NotebookLM Study Pack/);
  assert.match(nlm, /Kubernetes/);
});
