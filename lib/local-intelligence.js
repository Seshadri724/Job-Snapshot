/**
 * lib/local-intelligence.js
 *
 * 100% client-side intelligence, formatting, and security utility layer:
 * - Portable filename sanitization (path-traversal & OS reserved-name defense)
 * - Posting Clarity Score & Red-Flag Auditor
 * - Must-Have vs. Nice-to-Have requirement splitter
 * - Categorized Skill Signal extractor & Multi-Job Skill-Graph aggregator
 * - Tailored Interview Prep Dossier generator (with optional Chrome Built-in AI enrichment)
 * - Standard Markdown, Obsidian YAML Frontmatter, NotebookLM Pack, and RFC-4180 CSV builders
 */

const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

const SKILL_CATALOG = [
  { term: 'TypeScript', category: 'Languages' },
  { term: 'JavaScript', category: 'Languages' },
  { term: 'Python', category: 'Languages' },
  { term: 'Rust', category: 'Languages' },
  { term: 'Go', category: 'Languages' },
  { term: 'Java', category: 'Languages' },
  { term: 'C++', category: 'Languages' },
  { term: 'C#', category: 'Languages' },
  { term: 'Swift', category: 'Languages' },
  { term: 'Kotlin', category: 'Languages' },
  { term: 'SQL', category: 'Data' },
  { term: 'React', category: 'Frontend' },
  { term: 'Next.js', category: 'Frontend' },
  { term: 'Vue', category: 'Frontend' },
  { term: 'Angular', category: 'Frontend' },
  { term: 'Tailwind', category: 'Frontend' },
  { term: 'Node.js', category: 'Backend' },
  { term: 'GraphQL', category: 'Backend' },
  { term: 'REST', category: 'Backend' },
  { term: 'gRPC', category: 'Backend' },
  { term: 'PostgreSQL', category: 'Data' },
  { term: 'MySQL', category: 'Data' },
  { term: 'MongoDB', category: 'Data' },
  { term: 'Redis', category: 'Data' },
  { term: 'Kafka', category: 'Data' },
  { term: 'Snowflake', category: 'Data' },
  { term: 'Spark', category: 'Data' },
  { term: 'Airflow', category: 'Data' },
  { term: 'Docker', category: 'Infra' },
  { term: 'Kubernetes', category: 'Infra' },
  { term: 'Terraform', category: 'Infra' },
  { term: 'AWS', category: 'Infra' },
  { term: 'GCP', category: 'Infra' },
  { term: 'Azure', category: 'Infra' },
  { term: 'CI/CD', category: 'Infra' },
  { term: 'GitHub Actions', category: 'Infra' },
  { term: 'Linux', category: 'Infra' },
  { term: 'PyTorch', category: 'AI/ML' },
  { term: 'TensorFlow', category: 'AI/ML' },
  { term: 'LLM', category: 'AI/ML' },
  { term: 'RAG', category: 'AI/ML' },
  { term: 'Fine-tuning', category: 'AI/ML' },
  { term: 'CUDA', category: 'AI/ML' },
  { term: 'Figma', category: 'Product' },
  { term: 'A/B Testing', category: 'Product' },
  { term: 'Security', category: 'Architecture' },
  { term: 'Distributed Systems', category: 'Architecture' },
  { term: 'Microservices', category: 'Architecture' },
  { term: 'System Design', category: 'Architecture' },
  { term: 'Observability', category: 'Architecture' },
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizeSegment(raw, fallback) {
  if (!raw || typeof raw !== 'string' || raw.startsWith('[Error:')) {
    return fallback;
  }

  let cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.\./g, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '');

  if (!cleaned || WINDOWS_RESERVED_NAMES.has(cleaned.toUpperCase())) {
    cleaned = fallback;
  }

  return cleaned.slice(0, 60);
}

export function buildSafeFilename(company, role, extension) {
  const safeCompany = sanitizeSegment(company, 'LinkedIn-Company');
  const safeRole = sanitizeSegment(role, 'Job-Posting');
  return `${safeCompany}_${safeRole}.${extension}`;
}

export function detectKeySignals(text, limit = 14) {
  if (!text || typeof text !== 'string') {
    return [];
  }
  const found = [];
  for (const item of SKILL_CATALOG) {
    const escaped = escapeRegex(item.term);
    const pattern = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'i');
    if (pattern.test(text)) {
      found.push(item);
      if (found.length >= limit) break;
    }
  }
  return found;
}

export function computeTextStats(text) {
  if (!text || typeof text !== 'string') {
    return { words: 0, readMinutes: 1 };
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.ceil(words / 220));
  return { words, readMinutes };
}

/**
 * Audits a job snapshot for transparency and quality signals (0-100 Clarity Score).
 *
 * @param {{ role: string, description: string, metadata?: { salary?: string, workplaceType?: string, location?: string } }} snapshot
 * @returns {{ score: number, grade: string, flags: Array<{ severity: 'warn' | 'info' | 'good', label: string }> }}
 */
export function auditPostingClarity(snapshot) {
  const desc = snapshot.description || '';
  const meta = snapshot.metadata || {};
  const flags = [];
  let score = 80;

  if (meta.salary || /(?:\$|£|€|₹)\s?\d[\d,.]*\s?(?:K|L|LPA)?/i.test(desc)) {
    score += 12;
    flags.push({ severity: 'good', label: 'Compensation range disclosed' });
  } else {
    score -= 15;
    flags.push({ severity: 'warn', label: 'No salary band disclosed' });
  }

  if (meta.workplaceType || /\b(remote|hybrid|on-site|onsite)\b/i.test(desc)) {
    score += 5;
    flags.push({ severity: 'good', label: 'Work mode specified' });
  } else {
    score -= 8;
    flags.push({ severity: 'info', label: 'Workplace policy unspecified' });
  }

  if (/\b(rockstar|ninja|guru|wear many hats|like a family)\b/i.test(desc)) {
    score -= 12;
    flags.push({ severity: 'warn', label: 'Vague culture buzzwords detected' });
  }

  if (/\b(fast-paced|self-starter|hit the ground running)\b/i.test(desc)) {
    score -= 5;
    flags.push({ severity: 'info', label: 'High-tempo onboarding language' });
  }

  const stats = computeTextStats(desc);
  if (stats.words < 120) {
    score -= 15;
    flags.push({ severity: 'warn', label: 'Unusually short description (<120 words)' });
  } else if (stats.words > 1400) {
    score -= 6;
    flags.push({ severity: 'info', label: 'Very long scope (>1,400 words)' });
  } else {
    score += 3;
  }

  score = Math.max(0, Math.min(100, score));
  const grade = score >= 85 ? 'High Clarity' : score >= 65 ? 'Moderate' : 'Low Clarity';
  return { score, grade, flags };
}

/**
 * Splits bulleted requirements into Must-Have vs. Nice-to-Have buckets.
 *
 * @param {string} description
 * @returns {{ mustHave: string[], niceToHave: string[] }}
 */
export function splitRequirements(description) {
  if (!description || typeof description !== 'string') {
    return { mustHave: [], niceToHave: [] };
  }

  const lines = description.split('\n').map((l) => l.trim()).filter(Boolean);
  const mustHave = [];
  const niceToHave = [];
  let mode = 'neutral';

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/^(?:#{1,4}\s*)?(?:preferred|nice to have|bonus|plus|good to have)/i.test(lower)) {
      mode = 'nice';
      continue;
    }
    if (/^(?:#{1,4}\s*)?(?:requirements|qualifications|what you bring|must have|minimum qualifications|basic qualifications)/i.test(lower)) {
      mode = 'must';
      continue;
    }
    if (/^(?:#{1,4}\s*)?(?:benefits|perks|about us|equal opportunity)/i.test(lower)) {
      mode = 'neutral';
      continue;
    }

    const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      const cleaned = bulletMatch[1].replace(/\*\*/g, '').trim();
      if (cleaned.length >= 12) {
        if (mode === 'nice' && niceToHave.length < 6) {
          niceToHave.push(cleaned);
        } else if (mode === 'must' && mustHave.length < 8) {
          mustHave.push(cleaned);
        }
      }
    }
  }

  return { mustHave, niceToHave };
}

/**
 * Generates tailored interview preparation questions directly grounded
 * in the detected skills, seniority, and requirements.
 *
 * @param {{ role: string, company: string, description: string }} snapshot
 * @param {Array<{ term: string, category: string }>} signals
 * @returns {string[]}
 */
export function generateInterviewQuestions(snapshot, signals) {
  const questions = [];
  const topTerms = signals.slice(0, 3).map((s) => s.term);

  if (topTerms.length > 0) {
    questions.push(
      `Deep-Dive Architecture: Walk through a production system where you used ${topTerms.join(', ')}—what trade-offs did you make under scale or failure?`
    );
  }
  if (/\b(staff|principal|lead|senior|architect|manager)\b/i.test(snapshot.role || '')) {
    questions.push(
      `Scope & Influence: Describe an ambiguous cross-team initiative you drove end-to-end without direct authority.`
    );
  } else {
    questions.push(
      `Execution Ownership: Walk through a tricky bug or delivery bottleneck you resolved independently from root cause to rollout.`
    );
  }

  questions.push(
    `Hiring Manager Question: "What does a standout first 90 days look like for this ${snapshot.role} role at ${snapshot.company}, and what is the biggest bottleneck on the team right now?"`
  );

  return questions;
}

/**
 * Attempts on-device Chrome Built-in AI (`LanguageModel` / `Summarizer`) triage
 * when available in the user's browser; returns null gracefully when unavailable.
 *
 * @param {{ role: string, company: string, description: string }} snapshot
 * @returns {Promise<string | null>}
 */
export async function tryOnDeviceAiSummary(snapshot) {
  try {
    if (typeof globalThis.Summarizer !== 'undefined' && typeof globalThis.Summarizer.availability === 'function') {
      const status = await globalThis.Summarizer.availability();
      if (status === 'available') {
        const summarizer = await globalThis.Summarizer.create({
          type: 'key-points',
          format: 'markdown',
          length: 'short',
        });
        const output = await summarizer.summarize(snapshot.description.slice(0, 8000));
        summarizer.destroy?.();
        return typeof output === 'string' && output.trim() ? output.trim() : null;
      }
    }
  } catch {
    // Gracefully fall back to deterministic local intelligence.
  }
  return null;
}

function escapeYaml(value) {
  return String(value || '').replace(/"/g, '\\"');
}

/**
 * Generates portable Markdown with optional Obsidian YAML Frontmatter
 * and optional Interview Prep & Red-Flag Dossier section.
 *
 * @param {any} snapshot
 * @param {{ obsidianYaml?: boolean, includePrepDossier?: boolean, aiSummary?: string | null }} [options]
 * @returns {string}
 */
export function buildMarkdown(snapshot, options = {}) {
  const { obsidianYaml = false, includePrepDossier = false, aiSummary = null } = options;
  const meta = snapshot.metadata || {};
  const signals = detectKeySignals(`${snapshot.role}\n${snapshot.description}`);
  const clarity = auditPostingClarity(snapshot);

  const lines = [];

  if (obsidianYaml) {
    lines.push(
      '---',
      `company: "${escapeYaml(snapshot.company)}"`,
      `role: "${escapeYaml(snapshot.role)}"`,
      `source: "${escapeYaml(snapshot.url)}"`,
      `board: "${escapeYaml(snapshot.sourceBoard || 'LinkedIn')}"`,
      `captured: "${escapeYaml(snapshot.timestamp)}"`,
      `workplace: "${escapeYaml(meta.workplaceType || 'Unspecified')}"`,
      `salary: "${escapeYaml(meta.salary || 'Undisclosed')}"`,
      `clarity_score: ${clarity.score}`,
      `skills: [${signals.map((s) => `"${escapeYaml(s.term)}"`).join(', ')}]`,
      'status: "saved"',
      '---',
      ''
    );
  }

  lines.push(
    `# ${snapshot.role}`,
    '',
    `**Company:** ${snapshot.company}`,
    `**Source:** [${snapshot.sourceBoard || 'LinkedIn'} Job Posting](${snapshot.url})`,
    `**Captured:** ${snapshot.timestamp}`
  );

  const extraMeta = [
    meta.location ? `**Location:** ${meta.location}` : '',
    meta.workplaceType ? `**Workplace:** ${meta.workplaceType}` : '',
    meta.employmentType ? `**Employment Type:** ${meta.employmentType}` : '',
    meta.salary ? `**Compensation:** ${meta.salary}` : '',
  ].filter(Boolean);

  if (extraMeta.length > 0) {
    lines.push(...extraMeta);
  }

  lines.push('', '---', '', '## Job Description', '', snapshot.description);

  if (includePrepDossier) {
    const reqs = splitRequirements(snapshot.description);
    const questions = generateInterviewQuestions(snapshot, signals);

    lines.push('', '---', '', '## Interview Prep & Signal Dossier', '');
    lines.push(`**Posting Clarity Score:** ${clarity.score}/100 (${clarity.grade})`);

    if (clarity.flags.length > 0) {
      lines.push('', '### Transparency & Risk Checks');
      for (const flag of clarity.flags) {
        const tag = flag.severity === 'good' ? '[OK]' : flag.severity === 'warn' ? '[FLAG]' : '[NOTE]';
        lines.push(`- ${tag} ${flag.label}`);
      }
    }

    if (aiSummary) {
      lines.push('', '### On-Device AI Summary', '', aiSummary);
    }

    if (signals.length > 0) {
      lines.push('', '### Detected Skills & Signals', '', signals.map((s) => `\`${s.term}\``).join(' · '));
    }

    if (reqs.mustHave.length > 0) {
      lines.push('', '### Core Requirements');
      for (const item of reqs.mustHave) lines.push(`- [ ] ${item}`);
    }

    if (reqs.niceToHave.length > 0) {
      lines.push('', '### Nice-to-Have Signals');
      for (const item of reqs.niceToHave) lines.push(`- [ ] ${item}`);
    }

    lines.push('', '### Tailored Interview Prep Prompts');
    for (const q of questions) {
      lines.push(`- ${q}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

/**
 * Aggregates skill frequency across all saved jobs in the local Vault
 * to surface the highest-leverage skills across the user's target roles.
 *
 * @param {Array<{ role: string, description: string }>} jobs
 * @returns {Array<{ term: string, count: number, percent: number }>}
 */
export function buildSkillGraph(jobs) {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return [];
  }
  const counts = new Map();
  for (const job of jobs) {
    const signals = detectKeySignals(`${job.role || ''}\n${job.description || ''}`, 25);
    for (const sig of signals) {
      counts.set(sig.term, (counts.get(sig.term) || 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([term, count]) => ({
      term,
      count,
      percent: Math.round((count / jobs.length) * 100),
    }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, 10);
}

/**
 * Escapes a single CSV field per RFC-4180 and neutralizes spreadsheet formula injection.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function escapeCsvField(value) {
  let str = String(value ?? '');
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds an RFC-4180 CSV tracker export of all Vault jobs ready for Google Sheets or Excel.
 *
 * @param {Array<any>} jobs
 * @returns {string}
 */
export function buildVaultCsv(jobs) {
  const headers = [
    'Captured',
    'Company',
    'Role',
    'Board',
    'Workplace',
    'Compensation',
    'Location',
    'Clarity Score',
    'Top Skills',
    'URL',
  ];

  const rows = [headers.map(escapeCsvField).join(',')];
  for (const job of jobs) {
    const meta = job.metadata || {};
    const clarity = auditPostingClarity(job);
    const skills = detectKeySignals(`${job.role}\n${job.description}`, 6)
      .map((s) => s.term)
      .join('; ');
    rows.push(
      [
        job.timestamp,
        job.company,
        job.role,
        job.sourceBoard || 'LinkedIn',
        meta.workplaceType || '',
        meta.salary || '',
        meta.location || '',
        clarity.score,
        skills,
        job.url,
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }
  return rows.join('\r\n') + '\r\n';
}

/**
 * Bundles all Vault jobs + aggregated Skill Graph into a single NotebookLM-ready Markdown pack.
 *
 * @param {Array<any>} jobs
 * @returns {string}
 */
export function buildNotebookLmBundle(jobs) {
  const graph = buildSkillGraph(jobs);
  const lines = [
    '# Career Target Vault — NotebookLM Study Pack',
    '',
    `**Total Saved Roles:** ${jobs.length}`,
    `**Generated:** ${new Date().toISOString()}`,
    '',
    '## Cross-Role Skill Demand Graph',
    '',
  ];

  if (graph.length > 0) {
    for (const item of graph) {
      lines.push(`- **${item.term}:** appears in ${item.count}/${jobs.length} roles (${item.percent}%)`);
    }
  } else {
    lines.push('- No repeated technical skills detected yet.');
  }

  for (const job of jobs) {
    lines.push('', '---', '', buildMarkdown(job, { includePrepDossier: true }));
  }

  return lines.join('\n');
}
