/**
 * lib/docx-bundler.js
 *
 * Local browser-compatible wrapper around `@jinzhongjia/markdown-docx`.
 * Run `npm run build` to bundle this entry into `dist/lib/docx-bundler.js`
 * so the extension runs 100% offline under Manifest V3's strict `script-src 'self'` CSP.
 * No manual OOXML construction is performed.
 */

import markdownDocx, { Packer } from '@jinzhongjia/markdown-docx';

export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function convertMarkdownToDocxBlob(markdownContent) {
  if (typeof markdownContent !== 'string' || !markdownContent.trim()) {
    throw new Error('Cannot generate DOCX from empty Markdown content.');
  }

  const doc = await markdownDocx(markdownContent);
  const rawBlob = await Packer.toBlob(doc);

  if (rawBlob.type === DOCX_MIME_TYPE) {
    return rawBlob;
  }

  return new Blob([rawBlob], { type: DOCX_MIME_TYPE });
}
