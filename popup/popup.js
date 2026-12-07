/**
 * popup/popup.js
 *
 * UI state machine, 4-tab intelligence studio, local IndexedDB Vault,
 * on-device Chrome AI enrichment, and Markdown/DOCX/CSV/NotebookLM export pipeline.
 * Strictly zero `innerHTML` and zero `alert()`.
 */

import { convertMarkdownToDocxBlob } from '../lib/docx-bundler.js';
import {
  auditPostingClarity,
  buildMarkdown,
  buildNotebookLmBundle,
  buildSafeFilename,
  buildSkillGraph,
  buildVaultCsv,
  computeTextStats,
  detectKeySignals,
  generateInterviewQuestions,
  tryOnDeviceAiSummary,
} from '../lib/local-intelligence.js';
import {
  checkVaultDiff,
  deleteVaultSnapshot,
  listVaultSnapshots,
  saveSnapshotToVault,
} from '../lib/vault.js';

const DEFAULT_ERROR_TEXT =
  'Could not detect a job posting on this page. Ensure you are on a specific LinkedIn job view.';

const el = {
  app: document.querySelector('.app'),
  mainRegion: document.getElementById('main-region'),
  statusLabel: document.getElementById('status-label'),
  viewExtracting: document.getElementById('view-extracting'),
  viewPreview: document.getElementById('view-preview'),
  viewError: document.getElementById('view-error'),
  previewCompany: document.getElementById('preview-company'),
  previewRole: document.getElementById('preview-role'),
  clarityBadge: document.getElementById('clarity-badge'),
  diffBanner: document.getElementById('diff-banner'),
  previewDescription: document.getElementById('preview-description'),
  previewMarkdown: document.getElementById('preview-markdown'),
  metaChips: document.getElementById('meta-chips'),
  editMetaPanel: document.getElementById('edit-meta-panel'),
  btnEditMeta: document.getElementById('btn-edit-meta'),
  inputCompany: document.getElementById('input-company'),
  inputRole: document.getElementById('input-role'),
  statWords: document.getElementById('stat-words'),
  statTier: document.getElementById('stat-tier'),
  statAi: document.getElementById('stat-ai'),
  flagsList: document.getElementById('flags-list'),
  signalsList: document.getElementById('signals-list'),
  prepList: document.getElementById('prep-list'),
  vaultCount: document.getElementById('vault-count'),
  skillGraph: document.getElementById('skill-graph'),
  vaultList: document.getElementById('vault-list'),
  toggleYaml: document.getElementById('toggle-yaml'),
  togglePrep: document.getElementById('toggle-prep'),
  errorMessage: document.getElementById('error-message'),
  btnDownloadMd: document.getElementById('btn-download-md'),
  btnDownloadDocx: document.getElementById('btn-download-docx'),
  btnCopyMd: document.getElementById('btn-copy-md'),
  btnSaveVault: document.getElementById('btn-save-vault'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  btnExportNlm: document.getElementById('btn-export-nlm'),
  btnRetry: document.getElementById('btn-retry'),
  btnRefresh: document.getElementById('btn-refresh'),
  toast: document.getElementById('toast'),
  tabs: [
    { btn: document.getElementById('tab-preview'), panel: document.getElementById('tabpanel-preview') },
    { btn: document.getElementById('tab-intel'), panel: document.getElementById('tabpanel-intel') },
    { btn: document.getElementById('tab-markdown'), panel: document.getElementById('tabpanel-markdown') },
    { btn: document.getElementById('tab-vault'), panel: document.getElementById('tabpanel-vault') },
  ],
};

/** @type {any} */
let currentSnapshot = null;
let currentAiSummary = null;
let toastTimerId = null;

function setUiState(nextState, statusText) {
  el.app.dataset.state = nextState;
  el.mainRegion.setAttribute('aria-busy', String(nextState === 'extracting'));

  const labels = {
    idle: 'Idle',
    extracting: 'Scanning',
    preview: 'Ready',
    exported: 'Exported',
    error: 'Error',
  };
  el.statusLabel.textContent = statusText || labels[nextState];

  el.viewExtracting.hidden = nextState !== 'extracting';
  el.viewPreview.hidden = nextState !== 'preview' && nextState !== 'exported';
  el.viewError.hidden = nextState !== 'error';

  const canExport = (nextState === 'preview' || nextState === 'exported') && currentSnapshot !== null;
  el.btnDownloadMd.disabled = !canExport;
  el.btnDownloadDocx.disabled = !canExport;
  el.btnCopyMd.disabled = !canExport;
  el.btnSaveVault.disabled = !canExport;
}

function showToast(message, tone) {
  if (toastTimerId !== null) clearTimeout(toastTimerId);
  el.toast.textContent = message;
  el.toast.dataset.tone = tone;
  el.toast.hidden = false;
  toastTimerId = setTimeout(() => {
    el.toast.hidden = true;
    toastTimerId = null;
  }, 3500);
}

function activateTab(activeIndex) {
  el.tabs.forEach((tab, idx) => {
    const isActive = idx === activeIndex;
    tab.btn.setAttribute('aria-selected', String(isActive));
    tab.panel.hidden = !isActive;
  });
  if (activeIndex === 3) {
    refreshVaultView();
  }
}

function createChip(text, isAccent = false) {
  const span = document.createElement('span');
  span.className = isAccent ? 'chip chip-accent' : 'chip';
  span.textContent = text;
  return span;
}

function getExportOptions() {
  return {
    obsidianYaml: Boolean(el.toggleYaml.checked),
    includePrepDossier: Boolean(el.togglePrep.checked),
    aiSummary: currentAiSummary,
  };
}

function syncRenderedText() {
  if (!currentSnapshot) return;
  el.previewCompany.textContent = currentSnapshot.company;
  el.previewRole.textContent = currentSnapshot.role;
  el.previewDescription.textContent = currentSnapshot.description;
  el.previewMarkdown.textContent = buildMarkdown(currentSnapshot, getExportOptions());
}

function triggerBlobDownload(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
}

async function refreshVaultView() {
  try {
    const jobs = await listVaultSnapshots();
    el.vaultCount.textContent = `${jobs.length} saved`;

    const graph = buildSkillGraph(jobs);
    if (graph.length > 0) {
      const graphNodes = graph.slice(0, 6).map((item) => {
        const row = document.createElement('div');
        row.className = 'graph-row';

        const name = document.createElement('span');
        name.textContent = item.term;

        const track = document.createElement('div');
        track.className = 'graph-bar-track';
        const fill = document.createElement('div');
        fill.className = 'graph-bar-fill';
        fill.style.width = `${item.percent}%`;
        track.appendChild(fill);

        const pct = document.createElement('span');
        pct.textContent = `${item.percent}%`;

        row.append(name, track, pct);
        return row;
      });
      el.skillGraph.replaceChildren(...graphNodes);
    } else {
      const empty = document.createElement('p');
      empty.className = 'extracting-text';
      empty.textContent = 'Save 2+ jobs to see your Cross-Role Skill Demand Graph.';
      el.skillGraph.replaceChildren(empty);
    }

    const listNodes = jobs.map((job) => {
      const li = document.createElement('li');
      li.className = 'vault-item';

      const metaDiv = document.createElement('div');
      metaDiv.className = 'vault-item-meta';

      const roleEl = document.createElement('p');
      roleEl.className = 'vault-item-role';
      roleEl.textContent = job.role;

      const compEl = document.createElement('p');
      compEl.className = 'vault-item-company';
      compEl.textContent = `${job.company} · ${job.sourceBoard || 'LinkedIn'}`;

      metaDiv.append(roleEl, compEl);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-btn';
      delBtn.textContent = '×';
      delBtn.title = 'Remove from Vault';
      delBtn.addEventListener('click', async () => {
        await deleteVaultSnapshot(job.url);
        await refreshVaultView();
        showToast('Removed from Vault', 'success');
      });

      li.append(metaDiv, delBtn);
      return li;
    });

    el.vaultList.replaceChildren(...listNodes);
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Vault unavailable.', 'error');
  }
}

async function renderSnapshot(snapshot, tiersUsed) {
  el.inputCompany.value = snapshot.company;
  el.inputRole.value = snapshot.role;

  // Clarity & Risk Audit
  const clarity = auditPostingClarity(snapshot);
  el.clarityBadge.textContent = `Clarity ${clarity.score}`;
  el.clarityBadge.dataset.grade = clarity.score >= 85 ? 'high' : clarity.score >= 65 ? 'mid' : 'low';

  const flagNodes = clarity.flags.map((flag) => {
    const li = document.createElement('li');
    li.dataset.severity = flag.severity;
    li.textContent = flag.label;
    return li;
  });
  el.flagsList.replaceChildren(...flagNodes);

  // Metadata Chips
  const meta = snapshot.metadata || {};
  const chips = [];
  if (snapshot.sourceBoard) chips.push(createChip(snapshot.sourceBoard));
  if (meta.workplaceType) chips.push(createChip(meta.workplaceType, true));
  if (meta.employmentType) chips.push(createChip(meta.employmentType));
  if (meta.salary) chips.push(createChip(meta.salary, true));
  if (meta.location) chips.push(createChip(meta.location));
  el.metaChips.replaceChildren(...chips);

  // Stats, Signals & Interview Prep
  const stats = computeTextStats(snapshot.description);
  el.statWords.textContent = `${stats.words.toLocaleString()} words · ~${stats.readMinutes}m`;
  el.statTier.textContent = tiersUsed.length > 0 ? tiersUsed.join(' + ') : 'Page DOM';
  el.statAi.textContent = 'Local Engine';

  const signals = detectKeySignals(`${snapshot.role}\n${snapshot.description}`);
  el.signalsList.replaceChildren(
    ...(signals.length > 0
      ? signals.map((s) => createChip(s.term, true))
      : [createChip('No standard tech signals detected')])
  );

  const questions = generateInterviewQuestions(snapshot, signals);
  el.prepList.replaceChildren(
    ...questions.map((q) => {
      const li = document.createElement('li');
      li.textContent = q;
      return li;
    })
  );

  syncRenderedText();

  // Check Vault Diff (detect silent JD edits)
  try {
    const diff = await checkVaultDiff(snapshot);
    if (diff.exists && diff.modified) {
      el.diffBanner.textContent = `Alert: This posting changed since your last Vault capture (rev ${diff.revisionCount}).`;
      el.diffBanner.hidden = false;
    } else {
      el.diffBanner.hidden = true;
    }
  } catch {
    el.diffBanner.hidden = true;
  }

  // Non-blocking on-device Chrome Built-in AI enrichment when available
  tryOnDeviceAiSummary(snapshot).then((summary) => {
    if (summary && currentSnapshot === snapshot) {
      currentAiSummary = summary;
      el.statAi.textContent = 'Chrome AI Active';
      syncRenderedText();
    }
  });
}

async function runExtraction() {
  currentSnapshot = null;
  currentAiSummary = null;
  el.editMetaPanel.hidden = true;
  el.btnEditMeta.setAttribute('aria-expanded', 'false');
  el.btnEditMeta.textContent = 'Edit';
  setUiState('extracting', 'Scanning');

  try {
    const response = await chrome.runtime.sendMessage({ type: 'REQUEST_JOB_SNAPSHOT' });
    if (!response || !response.ok || !response.data) {
      el.errorMessage.textContent = (response && response.error) || DEFAULT_ERROR_TEXT;
      setUiState('error', 'No Job');
      return;
    }

    currentSnapshot = response.data;
    await renderSnapshot(currentSnapshot, response.tiersUsed || []);
    setUiState('preview', 'Ready');
  } catch (err) {
    el.errorMessage.textContent = err instanceof Error ? err.message : DEFAULT_ERROR_TEXT;
    setUiState('error', 'Error');
  }
}

function handleMarkdownExport() {
  if (!currentSnapshot) return;
  try {
    const markdown = buildMarkdown(currentSnapshot, getExportOptions());
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const filename = buildSafeFilename(currentSnapshot.company, currentSnapshot.role, 'md');
    triggerBlobDownload(blob, filename);
    setUiState('exported', 'Exported');
    showToast(`Saved ${filename}`, 'success');
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Markdown export failed.', 'error');
  }
}

async function handleDocxExport() {
  if (!currentSnapshot) return;
  el.btnDownloadMd.disabled = true;
  el.btnDownloadDocx.disabled = true;
  const originalLabel = el.btnDownloadDocx.textContent;
  el.btnDownloadDocx.textContent = 'Building .docx…';

  try {
    const markdown = buildMarkdown(currentSnapshot, getExportOptions());
    const docxBlob = await convertMarkdownToDocxBlob(markdown);
    const filename = buildSafeFilename(currentSnapshot.company, currentSnapshot.role, 'docx');
    triggerBlobDownload(docxBlob, filename);
    setUiState('exported', 'Exported');
    showToast(`Saved ${filename}`, 'success');
  } catch (err) {
    setUiState('preview', 'Ready');
    showToast(err instanceof Error ? err.message : 'DOCX export failed.', 'error');
  } finally {
    el.btnDownloadDocx.textContent = originalLabel;
    const canExport = currentSnapshot !== null;
    el.btnDownloadMd.disabled = !canExport;
    el.btnDownloadDocx.disabled = !canExport;
  }
}

async function handleCopyMarkdown() {
  if (!currentSnapshot) return;
  try {
    await navigator.clipboard.writeText(buildMarkdown(currentSnapshot, getExportOptions()));
    showToast('Copied Markdown to clipboard', 'success');
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Clipboard copy failed.', 'error');
  }
}

async function handleSaveToVault() {
  if (!currentSnapshot) return;
  try {
    const result = await saveSnapshotToVault(currentSnapshot);
    el.diffBanner.hidden = true;
    const msg =
      result.status === 'modified'
        ? `Updated Vault (rev ${result.record.revisionCount})`
        : result.status === 'unchanged'
          ? 'Already up to date in Vault'
          : 'Saved snapshot to local Vault';
    showToast(msg, 'success');
    await refreshVaultView();
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Vault save failed.', 'error');
  }
}

// Event bindings
el.tabs.forEach((tab, idx) => tab.btn.addEventListener('click', () => activateTab(idx)));

el.btnEditMeta.addEventListener('click', () => {
  const opening = el.editMetaPanel.hidden;
  el.editMetaPanel.hidden = !opening;
  el.btnEditMeta.setAttribute('aria-expanded', String(opening));
  el.btnEditMeta.textContent = opening ? 'Done' : 'Edit';
  if (opening) el.inputCompany.focus();
});

el.inputCompany.addEventListener('input', (event) => {
  if (!currentSnapshot) return;
  currentSnapshot.company = event.target.value.trim() || '[Error: Company name could not be extracted]';
  syncRenderedText();
});

el.inputRole.addEventListener('input', (event) => {
  if (!currentSnapshot) return;
  currentSnapshot.role = event.target.value.trim() || '[Error: Role title could not be extracted]';
  syncRenderedText();
});

el.toggleYaml.addEventListener('change', syncRenderedText);
el.togglePrep.addEventListener('change', syncRenderedText);
el.btnDownloadMd.addEventListener('click', handleMarkdownExport);
el.btnDownloadDocx.addEventListener('click', handleDocxExport);
el.btnCopyMd.addEventListener('click', handleCopyMarkdown);
el.btnSaveVault.addEventListener('click', handleSaveToVault);
el.btnRetry.addEventListener('click', runExtraction);
el.btnRefresh.addEventListener('click', runExtraction);

el.btnExportCsv.addEventListener('click', async () => {
  const jobs = await listVaultSnapshots();
  if (jobs.length === 0) {
    showToast('Vault is empty — save a job first', 'error');
    return;
  }
  const csv = buildVaultCsv(jobs);
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'Job-Snapshot-Vault.csv');
  showToast(`Exported ${jobs.length} jobs to CSV`, 'success');
});

el.btnExportNlm.addEventListener('click', async () => {
  const jobs = await listVaultSnapshots();
  if (jobs.length === 0) {
    showToast('Vault is empty — save a job first', 'error');
    return;
  }
  const bundle = buildNotebookLmBundle(jobs);
  triggerBlobDownload(
    new Blob([bundle], { type: 'text/markdown;charset=utf-8' }),
    'NotebookLM-Career-Study-Pack.md'
  );
  showToast(`Exported NotebookLM pack (${jobs.length} jobs)`, 'success');
});

document.addEventListener('keydown', (event) => {
  const tag = event.target instanceof HTMLElement ? event.target.tagName : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'm' && !el.btnDownloadMd.disabled) handleMarkdownExport();
  else if (key === 'd' && !el.btnDownloadDocx.disabled) handleDocxExport();
  else if (key === 'c' && !el.btnCopyMd.disabled) handleCopyMarkdown();
  else if (key === 's' && !el.btnSaveVault.disabled) handleSaveToVault();
  else if (key === 'r') runExtraction();
});

document.addEventListener('DOMContentLoaded', () => {
  runExtraction();
});
