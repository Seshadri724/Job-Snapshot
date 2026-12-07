/**
 * content/extractor.js
 *
 * Isolated-world DOM extraction bridge for LinkedIn Job Snapshot Pro v3.0.
 * Enforces the exact 3-tier fallback strategy:
 *   Tier 1: Structured Data (JSON-LD JobPosting schema)
 *   Tier 2: Semantic / Accessible Selectors (h1, company link, #job-details)
 *   Tier 3: ARIA / Data Attributes ([data-job-id], [aria-label*="Job"], top-card)
 *
 * Works on LinkedIn Jobs natively and adapts cleanly to Greenhouse, Lever,
 * Ashby, Workday, and Wellfound via JSON-LD + semantic anchors.
 */

(() => {
  if (globalThis.__LINKEDIN_JOB_SNAPSHOT_EXTRACTOR_INITIALIZED__) {
    return;
  }
  globalThis.__LINKEDIN_JOB_SNAPSHOT_EXTRACTOR_INITIALIZED__ = true;

  const FIELD_ERRORS = Object.freeze({
    company: '[Error: Company name could not be extracted]',
    role: '[Error: Role title could not be extracted]',
    description: '[Error: Job description could not be extracted]',
  });

  const NO_JOB_ERROR_MESSAGE =
    'Could not detect a job posting on this page. Ensure you are on a specific LinkedIn job view.';

  function normalizeMarkdownText(input) {
    if (!input || typeof input !== 'string') {
      return '';
    }
    return input
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ')
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function normalizeSingleLine(input) {
    if (!input || typeof input !== 'string') {
      return '';
    }
    return input.replace(/\s+/g, ' ').trim();
  }

  function canonicalizeJobUrl(rawHref) {
    try {
      const parsed = new URL(rawHref);
      const viewMatch = parsed.pathname.match(/\/jobs\/view\/(\d+)/);
      if (viewMatch && parsed.hostname.endsWith('linkedin.com')) {
        return `https://www.linkedin.com/jobs/view/${viewMatch[1]}/`;
      }
      const currentJobId = parsed.searchParams.get('currentJobId');
      if (currentJobId && /^\d+$/.test(currentJobId) && parsed.hostname.endsWith('linkedin.com')) {
        return `https://www.linkedin.com/jobs/view/${currentJobId}/`;
      }
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return rawHref || '[Error: Page URL unavailable]';
    }
  }

  function detectSourceBoard(rawHref) {
    try {
      const host = new URL(rawHref).hostname.toLowerCase();
      if (host.includes('linkedin.com')) return 'LinkedIn';
      if (host.includes('greenhouse.io')) return 'Greenhouse';
      if (host.includes('lever.co')) return 'Lever';
      if (host.includes('ashbyhq.com')) return 'Ashby';
      if (host.includes('myworkdayjobs.com')) return 'Workday';
      if (host.includes('wellfound.com')) return 'Wellfound';
      return host;
    } catch {
      return 'Web';
    }
  }

  function htmlStringToMarkdown(html) {
    if (!html || typeof html !== 'string') {
      return '';
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    return extractMarkdownFromElement(doc.body);
  }

  function extractMarkdownFromElement(root) {
    if (!root) {
      return '';
    }

    const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'BUTTON', 'TEMPLATE']);
    const BLOCK_TAGS = new Set([
      'P',
      'DIV',
      'SECTION',
      'ARTICLE',
      'HEADER',
      'FOOTER',
      'BLOCKQUOTE',
      'PRE',
    ]);
    const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    const chunks = [];

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.nodeValue) {
          chunks.push(node.nodeValue);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return;
      }

      const el = /** @type {Element} */ (node);
      const tag = el.tagName.toUpperCase();

      if (IGNORED_TAGS.has(tag) || el.getAttribute('aria-hidden') === 'true') {
        return;
      }
      if (tag === 'BR') {
        chunks.push('\n');
        return;
      }
      if (HEADING_TAGS.has(tag)) {
        const inner = normalizeSingleLine(el.textContent);
        if (inner) {
          chunks.push(`\n\n### ${inner}\n\n`);
        }
        return;
      }
      if (tag === 'STRONG' || tag === 'B') {
        const inner = normalizeSingleLine(el.textContent);
        if (inner) {
          chunks.push(` **${inner}** `);
        }
        return;
      }
      if (tag === 'EM' || tag === 'I') {
        const inner = normalizeSingleLine(el.textContent);
        if (inner) {
          chunks.push(` *${inner}* `);
        }
        return;
      }
      if (tag === 'UL' || tag === 'OL') {
        chunks.push('\n');
        let index = 1;
        for (const child of el.children) {
          if (child.tagName.toUpperCase() === 'LI') {
            const prefix = tag === 'OL' ? `${index}. ` : '- ';
            chunks.push(`\n${prefix}`);
            for (const liChild of child.childNodes) {
              walk(liChild);
            }
            index += 1;
          } else {
            walk(child);
          }
        }
        chunks.push('\n\n');
        return;
      }
      if (tag === 'LI') {
        chunks.push('\n- ');
        for (const child of el.childNodes) {
          walk(child);
        }
        chunks.push('\n');
        return;
      }

      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock) chunks.push('\n');
      for (const child of el.childNodes) walk(child);
      if (isBlock) chunks.push('\n');
    }

    walk(root);
    return normalizeMarkdownText(chunks.join(''));
  }

  function isVisible(el) {
    if (!el || !(el instanceof HTMLElement)) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function formatJsonLdSalary(baseSalary) {
    if (!baseSalary || typeof baseSalary !== 'object') {
      return '';
    }
    const currency = baseSalary.currency || '';
    const valueObj = baseSalary.value || {};
    const min = valueObj.minValue ?? baseSalary.minValue;
    const max = valueObj.maxValue ?? baseSalary.maxValue;
    const single = valueObj.value ?? (typeof baseSalary.value === 'number' ? baseSalary.value : null);
    const unit = valueObj.unitText || baseSalary.unitText || '';

    const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n));
    if (min != null && max != null) {
      return normalizeSingleLine(`${currency} ${fmt(min)} - ${fmt(max)} ${unit ? `/ ${unit}` : ''}`);
    }
    if (single != null) {
      return normalizeSingleLine(`${currency} ${fmt(single)} ${unit ? `/ ${unit}` : ''}`);
    }
    return '';
  }

  function formatJsonLdLocation(jobLocation) {
    const loc = Array.isArray(jobLocation) ? jobLocation[0] : jobLocation;
    if (!loc) return '';
    if (typeof loc === 'string') return normalizeSingleLine(loc);
    const addr = loc.address || loc;
    if (typeof addr === 'string') return normalizeSingleLine(addr);
    const parts = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
      .map((part) => (typeof part === 'object' && part ? part.name : part))
      .filter(Boolean);
    return normalizeSingleLine(parts.join(', '));
  }

  /* --------------------------------------------------------------------------
   * TIER 1: Structured Data (JSON-LD)
   * ------------------------------------------------------------------------ */

  function findJobPostingSchema(node) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const match = findJobPostingSchema(item);
        if (match) return match;
      }
      return null;
    }
    const record = /** @type {Record<string, any>} */ (node);
    const typeField = record['@type'];
    if (typeField === 'JobPosting' || (Array.isArray(typeField) && typeField.includes('JobPosting'))) {
      return record;
    }
    if (Array.isArray(record['@graph'])) {
      return findJobPostingSchema(record['@graph']);
    }
    return null;
  }

  function extractTier1JsonLd() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      const raw = script.textContent;
      if (!raw || !raw.trim()) continue;

      try {
        const parsed = JSON.parse(raw);
        const posting = findJobPostingSchema(parsed);
        if (!posting) continue;

        const role = normalizeSingleLine(posting.title || posting.name || '');
        let company = '';
        if (typeof posting.hiringOrganization === 'string') {
          company = normalizeSingleLine(posting.hiringOrganization);
        } else if (posting.hiringOrganization && typeof posting.hiringOrganization === 'object') {
          company = normalizeSingleLine(posting.hiringOrganization.name || '');
        }

        const rawDesc = typeof posting.description === 'string' ? posting.description : '';
        const description = rawDesc.includes('<')
          ? htmlStringToMarkdown(rawDesc)
          : normalizeMarkdownText(rawDesc);

        const location = formatJsonLdLocation(posting.jobLocation);
        const workplaceType = posting.jobLocationType === 'TELECOMMUTE' ? 'Remote' : '';
        const employmentType = Array.isArray(posting.employmentType)
          ? normalizeSingleLine(posting.employmentType.join(', '))
          : normalizeSingleLine(posting.employmentType || '');
        const salary = formatJsonLdSalary(posting.baseSalary);
        const datePosted = normalizeSingleLine(posting.datePosted || '');

        if (role || company || description) {
          return {
            company,
            role,
            description,
            metadata: { location, workplaceType, employmentType, salary, datePosted },
          };
        }
      } catch {
        // Ignore malformed JSON-LD and continue.
      }
    }

    return {
      company: '',
      role: '',
      description: '',
      metadata: { location: '', workplaceType: '', employmentType: '', salary: '', datePosted: '' },
    };
  }

  /* --------------------------------------------------------------------------
   * TIER 2: Semantic / Accessible Selectors (Primary DOM)
   * ------------------------------------------------------------------------ */

  function findLargestTextBlock(container) {
    if (!container) return '';
    const candidates = container.querySelectorAll('article, section, div');
    let bestText = '';
    for (const el of candidates) {
      if (el.querySelector('nav, header, footer')) continue;
      const text = extractMarkdownFromElement(el);
      if (text.length > bestText.length && text.length >= 80) {
        bestText = text;
      }
    }
    return bestText;
  }

  function parseHeaderMetadata(text) {
    const workplaceMatch = text.match(/\b(Remote|Hybrid|On-site|Onsite)\b/i);
    const employmentMatch = text.match(
      /\b(Full-time|Part-time|Contract|Internship|Temporary|Freelance)\b/i
    );
    const salaryMatch = text.match(
      /(?:\$|£|€|₹|USD|EUR|GBP|INR)\s?\d[\d,.]*\s?(?:K|M|L|LPA|Cr)?(?:\s?(?:-|–|to)\s?(?:\$|£|€|₹)?\d[\d,.]*\s?(?:K|M|L|LPA|Cr)?)?(?:\s?\/?\s?(?:yr|year|hr|hour|mo|month))?/i
    );
    return {
      workplaceType: workplaceMatch ? workplaceMatch[1] : '',
      employmentType: employmentMatch ? employmentMatch[1] : '',
      salary: salaryMatch ? normalizeSingleLine(salaryMatch[0]) : '',
    };
  }

  function extractTier2SemanticDom() {
    const scope = document.querySelector('main') || document.body;

    let role = '';
    const headings = scope.querySelectorAll('h1');
    for (const h1 of headings) {
      const candidate = normalizeSingleLine(h1.textContent);
      if (candidate && isVisible(h1)) {
        role = candidate;
        break;
      }
    }
    if (!role && headings.length > 0) {
      role = normalizeSingleLine(headings[0].textContent);
    }

    let company = '';
    const companyLinks = scope.querySelectorAll('a[href*="/company/"]');
    for (const link of companyLinks) {
      const candidate = normalizeSingleLine(link.textContent);
      if (candidate && candidate.length <= 140 && isVisible(link)) {
        company = candidate;
        break;
      }
    }
    if (!company) {
      const ogSite = document.querySelector('meta[property="og:site_name"]')?.getAttribute('content');
      if (ogSite && !/linkedin|greenhouse|lever|ashby|workday/i.test(ogSite)) {
        company = normalizeSingleLine(ogSite);
      }
    }

    let description = '';
    const jobDetailsEl =
      document.querySelector('#job-details') ||
      document.querySelector('[data-qa="job-description"]') ||
      document.querySelector('#content');
    if (jobDetailsEl) {
      description = extractMarkdownFromElement(jobDetailsEl);
    }

    const topCard = document.querySelector('[class*="job-details-jobs-unified-top-card"]');
    if (!description) {
      description = findLargestTextBlock(topCard?.parentElement || scope);
    }

    const headerText = topCard ? normalizeSingleLine(topCard.textContent) : normalizeSingleLine(scope.textContent).slice(0, 600);
    const parsedMeta = parseHeaderMetadata(headerText);

    return {
      company,
      role,
      description,
      metadata: {
        location: '',
        workplaceType: parsedMeta.workplaceType,
        employmentType: parsedMeta.employmentType,
        salary: parsedMeta.salary,
        datePosted: '',
      },
    };
  }

  /* --------------------------------------------------------------------------
   * TIER 3: ARIA / Data Attributes (Last-Resort Fallback)
   * ------------------------------------------------------------------------ */

  function collectTextNodes(container) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parentTag = node.parentElement?.tagName.toUpperCase();
        if (parentTag === 'SCRIPT' || parentTag === 'STYLE' || parentTag === 'NOSCRIPT' || parentTag === 'BUTTON') {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue && node.nodeValue.trim().length > 0
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });
    const lines = [];
    let current = walker.nextNode();
    while (current) {
      const cleaned = normalizeSingleLine(current.nodeValue);
      if (cleaned) lines.push(cleaned);
      current = walker.nextNode();
    }
    return lines;
  }

  function extractTier3AriaFallback() {
    const container =
      document.querySelector('[data-job-id]') ||
      document.querySelector('[aria-label*="Job"]') ||
      document.querySelector('[class*="job-details-jobs-unified-top-card"]');

    if (!container) {
      return {
        company: '',
        role: '',
        description: '',
        metadata: { location: '', workplaceType: '', employmentType: '', salary: '', datePosted: '' },
      };
    }

    const lines = collectTextNodes(container);
    const role = lines[0] || '';
    const company = lines[1] || '';
    const parentRegion = container.closest('main, section, [role="main"]') || container.parentElement;
    const description = parentRegion
      ? extractMarkdownFromElement(parentRegion)
      : normalizeMarkdownText(lines.join('\n'));
    const parsedMeta = parseHeaderMetadata(lines.join(' '));

    return {
      company,
      role,
      description,
      metadata: {
        location: '',
        workplaceType: parsedMeta.workplaceType,
        employmentType: parsedMeta.employmentType,
        salary: parsedMeta.salary,
        datePosted: '',
      },
    };
  }

  /* --------------------------------------------------------------------------
   * ORCHESTRATION, AUTO-EXPAND & SCROLL-RETRY RESILIENCE
   * ------------------------------------------------------------------------ */

  async function expandTruncatedDescriptionIfNeeded() {
    const scope = document.querySelector('#job-details')?.parentElement || document.querySelector('main');
    if (!scope) return false;
    const buttons = scope.querySelectorAll('button');
    for (const btn of buttons) {
      const label = normalizeSingleLine(btn.textContent || btn.getAttribute('aria-label') || '').toLowerCase();
      if ((label === 'see more' || label === 'show more' || label.includes('see more description')) && isVisible(btn)) {
        btn.click();
        await new Promise((resolve) => setTimeout(resolve, 250));
        return true;
      }
    }
    return false;
  }

  function mergeMetadata(base, next) {
    return {
      location: base.location || next.location || '',
      workplaceType: base.workplaceType || next.workplaceType || '',
      employmentType: base.employmentType || next.employmentType || '',
      salary: base.salary || next.salary || '',
      datePosted: base.datePosted || next.datePosted || '',
    };
  }

  function runMultiTierPass() {
    const tiersUsed = [];

    const t1 = extractTier1JsonLd();
    let company = t1.company;
    let role = t1.role;
    let description = t1.description;
    let metadata = { ...t1.metadata };
    if (company || role || description) tiersUsed.push('JSON-LD');

    if (!company || !role || !description || !metadata.salary || !metadata.workplaceType) {
      const t2 = extractTier2SemanticDom();
      const usedT2Core =
        (!company && Boolean(t2.company)) ||
        (!role && Boolean(t2.role)) ||
        (!description && Boolean(t2.description));
      company = company || t2.company;
      role = role || t2.role;
      description = description || t2.description;
      metadata = mergeMetadata(metadata, t2.metadata);
      if (usedT2Core) tiersUsed.push('Semantic DOM');
    }

    if (!company || !role || !description) {
      const t3 = extractTier3AriaFallback();
      const usedT3Core =
        (!company && Boolean(t3.company)) ||
        (!role && Boolean(t3.role)) ||
        (!description && Boolean(t3.description));
      company = company || t3.company;
      role = role || t3.role;
      description = description || t3.description;
      metadata = mergeMetadata(metadata, t3.metadata);
      if (usedT3Core) tiersUsed.push('ARIA/Data Fallback');
    }

    return {
      company: normalizeSingleLine(company),
      role: normalizeSingleLine(role),
      description: normalizeMarkdownText(description),
      metadata,
      tiersUsed,
    };
  }

  async function scrollJobDetailsAndWait() {
    const scrollContainer =
      document.querySelector('.jobs-search__job-details--wrapper') ||
      document.querySelector('[class*="job-details-jobs-unified-top-card"]')?.parentElement ||
      document.querySelector('main');

    if (scrollContainer && scrollContainer.scrollHeight > scrollContainer.clientHeight) {
      scrollContainer.scrollBy({ top: 450, behavior: 'instant' });
    } else {
      window.scrollBy({ top: 450, behavior: 'instant' });
    }
    await new Promise((resolve) => setTimeout(resolve, 450));
  }

  async function extractJobSnapshot() {
    await expandTruncatedDescriptionIfNeeded();
    let result = runMultiTierPass();

    if (!result.description) {
      await scrollJobDetailsAndWait();
      await expandTruncatedDescriptionIfNeeded();
      result = runMultiTierPass();
    }

    const hasAnyCoreField = Boolean(result.company || result.role || result.description);
    const hasMinimumJobContext = Boolean(result.role && (result.company || result.description));

    const payload = {
      company: result.company || FIELD_ERRORS.company,
      role: result.role || FIELD_ERRORS.role,
      description: result.description || FIELD_ERRORS.description,
      url: canonicalizeJobUrl(window.location.href),
      sourceBoard: detectSourceBoard(window.location.href),
      timestamp: new Date().toISOString(),
      metadata: result.metadata,
    };

    if (!hasAnyCoreField || !hasMinimumJobContext) {
      return {
        ok: false,
        data: payload,
        tiersUsed: result.tiersUsed,
        error: NO_JOB_ERROR_MESSAGE,
      };
    }

    return {
      ok: true,
      data: payload,
      tiersUsed: result.tiersUsed,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'EXTRACT_JOB_SNAPSHOT') {
      return false;
    }

    extractJobSnapshot()
      .then((response) => sendResponse(response))
      .catch((err) => {
        sendResponse({
          ok: false,
          data: {
            company: FIELD_ERRORS.company,
            role: FIELD_ERRORS.role,
            description: FIELD_ERRORS.description,
            url: canonicalizeJobUrl(window.location.href),
            sourceBoard: detectSourceBoard(window.location.href),
            timestamp: new Date().toISOString(),
            metadata: { location: '', workplaceType: '', employmentType: '', salary: '', datePosted: '' },
          },
          tiersUsed: [],
          error: err instanceof Error ? err.message : NO_JOB_ERROR_MESSAGE,
        });
      });

    return true;
  });
})();
