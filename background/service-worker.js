/**
 * background/service-worker.js
 *
 * Orchestration layer for LinkedIn Job Snapshot Pro v3.0.
 * Uses strictly `activeTab`, `scripting`, and `downloads` (least privilege).
 * Supports LinkedIn natively plus on-demand ISOLATED-world extraction on
 * major ATS job boards (Greenhouse, Lever, Ashby, Workday, Wellfound).
 */

const SUPPORTED_JOB_HOSTS = [
  'linkedin.com',
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'jobs.lever.co',
  'jobs.ashbyhq.com',
  'myworkdayjobs.com',
  'wellfound.com',
];

/**
 * Validates that the active tab is an HTTPS job board we can safely inspect.
 *
 * @param {string | undefined} rawUrl
 * @returns {boolean}
 */
function isSupportedJobUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    return SUPPORTED_JOB_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs.length > 0 ? tabs[0] : null;
}

/**
 * Sends extraction command to the active tab, injecting `content/extractor.js`
 * into the ISOLATED world on demand if not yet present.
 *
 * @param {number} tabId
 * @returns {Promise<object>}
 */
async function extractFromTab(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_JOB_SNAPSHOT' });
  } catch (initialError) {
    const message = initialError instanceof Error ? initialError.message : String(initialError);
    const missingReceiver =
      message.includes('Receiving end does not exist') ||
      message.includes('Could not establish connection');

    if (!missingReceiver) {
      throw initialError;
    }

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
      world: 'ISOLATED',
    });

    return await chrome.tabs.sendMessage(tabId, { type: 'EXTRACT_JOB_SNAPSHOT' });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  if (message.type === 'REQUEST_JOB_SNAPSHOT') {
    (async () => {
      try {
        const tab = await getActiveTab();
        if (!tab || typeof tab.id !== 'number') {
          sendResponse({
            ok: false,
            error: 'No active browser tab was found. Focus a job posting and retry.',
          });
          return;
        }

        if (!isSupportedJobUrl(tab.url)) {
          sendResponse({
            ok: false,
            error:
              'Could not detect a job posting on this page. Ensure you are on a specific LinkedIn (or Greenhouse/Lever/Ashby/Workday/Wellfound) job view.',
          });
          return;
        }

        const result = await extractFromTab(tab.id);
        sendResponse(result);
      } catch (err) {
        sendResponse({
          ok: false,
          error:
            err instanceof Error
              ? `Extraction failed: ${err.message}`
              : 'Could not detect a job posting on this page. Ensure you are on a specific LinkedIn job view.',
        });
      }
    })();

    return true;
  }

  if (message.type === 'DOWNLOAD_FILE_FALLBACK') {
    (async () => {
      try {
        const { url, filename } = message.payload || {};
        if (!url || !filename) {
          sendResponse({ ok: false, error: 'Missing download URL or filename.' });
          return;
        }
        const downloadId = await chrome.downloads.download({
          url,
          filename,
          saveAs: false,
        });
        sendResponse({ ok: true, downloadId });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Download failed.',
        });
      }
    })();

    return true;
  }

  return false;
});
