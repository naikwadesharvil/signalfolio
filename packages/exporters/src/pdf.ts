import { chromium } from 'playwright';
import type { CareerProfileDoc } from '@signalfolio/schema';
import { renderAtsResumeHtml, type AtsExportOptions } from './ats-html.js';

let pdfQueue: Promise<unknown> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = pdfQueue.then(fn, fn);
  pdfQueue = next.catch(() => undefined);
  return next;
}

export async function exportResumePdfBuffer(
  profile: CareerProfileDoc,
  options: AtsExportOptions = {},
): Promise<Uint8Array> {
  const html = renderAtsResumeHtml(profile, options);

  return runSerialized(async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load', timeout: 10000 });
      const buffer = await page.pdf({
        format: 'Letter',
        printBackground: true,
        margin: { top: '0.45in', right: '0.5in', bottom: '0.45in', left: '0.5in' },
      });
      return new Uint8Array(buffer);
    } finally {
      await browser.close();
    }
  });
}
