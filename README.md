# Job-Snapshot

**Local-first AI career intelligence for job seekers** — turn any job posting into a structured snapshot, red-flag audit, skill graph, and interview prep dossier — in Markdown, Word, CSV, or NotebookLM-ready format.

## Overview

Job-Snapshot is a 100% local-first Chrome extension (Manifest V3) that captures job postings from LinkedIn and major ATS boards, scores them for clarity and risk, maps the skill demand, and prepares you for interviews — without sending a single byte to a cloud backend.

## Features

- **Resilient 3-tier extractor** — JSON-LD → Semantic DOM → ARIA/data-attribute fallback, with auto-"See more" expansion and scroll-retry hydration across LinkedIn, Greenhouse, Lever, Ashby, Workday, and Wellfound.
- **Posting Clarity Score & Red-Flag Audit** — deterministic local scoring for salary transparency, workplace policy clarity, and vague culture language.
- **Interview Prep Dossier** — generated prep prompts, question banks, and Obsidian-ready YAML frontmatter.
- **Local IndexedDB Vault** — save postings, SHA-256 diffing to detect silent edits since last capture.
- **Cross-job Skill Demand Graph** — aggregate skills across saved jobs and exports.
- **Multi-format exports** — `.md`, `.docx`, CSV (RFC-4180 formula-safe), NotebookLM study pack.

## How It Works

1. Navigate to a supported job board.
2. Extension extracts the posting via fallback chain.
3. Clarity/red-flag scoring runs locally.
4. Interview prep dossiers are generated.
5. User saves to vault; change diffs are detected.
6. Exports are produced per user preference.

## Tech Stack

- TypeScript-free vanilla JS (browser contexts)
- Chrome MV3 (service worker, content script, `activeTab`/`scripting`/`downloads` permissions)
- Local-first storage (IndexedDB)
- Offline NLP fallback engine

## Getting Started

```bash
git clone https://github.com/Seshadri724/Job-Snapshot.git
cd Job-Snapshot
npm install
npm test
npm run build
```

Load the generated `dist/` folder via `chrome://extensions` → **Developer mode** → **Load unpacked**.

## Testing

```bash
npm test
```

## Security & Privacy

- Strictly `activeTab`, `scripting`, and `downloads` permissions — no `<all_urls>`, no `tabs`, no telemetry, no external network calls.
- Content script runs in `ISOLATED` world.
- Extension pages enforce strict CSP.

## Roadmap

- On-device Chrome AI (Summarizer API) integration
- Voice-based interview copilot
- Autonomous outreach/review agents

## Author

Seshu Vangapandu — AI Engineer
