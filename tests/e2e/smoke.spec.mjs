import { test, expect } from '@playwright/test';
import { createHarness } from './harness.mjs';

test('extension redirects blocked pages and supports its rules', async () => {
  const harness = await createHarness();
  try {
    const unsupported = await harness.worker.evaluate(async () => {
      const failures = [];
      for (const site of ['instagram', 'facebook', 'youtube']) {
        const rules = await (await fetch(chrome.runtime.getURL(`platforms/${site}/rules.json`))).json();
        for (const rule of rules) {
          if (!rule.condition.regexFilter) continue;
          const result = await chrome.declarativeNetRequest.isRegexSupported({
            regex: rule.condition.regexFilter,
            isCaseSensitive: rule.condition.isUrlFilterCaseSensitive === true
          });
          if (!result.isSupported) failures.push(`${site} rule ${rule.id}: ${rule.condition.regexFilter} (${result.reason})`);
        }
      }
      return failures;
    });
    expect(unsupported, unsupported.join('\n')).toEqual([]);
    const page = await harness.context.newPage();
    for (const [url, fallback] of [
      ['https://www.instagram.com/explore/?blocked', 'https://www.instagram.com/direct/inbox/'],
      ['https://www.facebook.com/marketplace/?blocked', 'https://www.facebook.com/messages/'],
      ['https://www.youtube.com/shorts/example?blocked', 'https://www.youtube.com/']
    ]) {
      await page.goto(url);
      await expect(page).toHaveURL(fallback);
    }
    expect(harness.painted).toEqual([]);
    expect(harness.requests.filter(request => /\/(explore|marketplace|shorts)\//.test(request))).toEqual([]);
    await page.goto('https://www.youtube.com/watch?v=control&blocked');
    await expect.poll(() => harness.painted.length).toBeGreaterThan(0);
    expect(harness.unexpected).toEqual([]);
    expect(harness.requests.length).toBeGreaterThan(0);
  } finally {
    await harness.close();
  }
});
