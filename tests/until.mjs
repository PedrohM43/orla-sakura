import { setTimeout as delay } from "node:timers/promises";

// In this Playwright build waitForFunction can treat a Promise object as truthy
// before an asynchronous extension query resolves to false. Poll the actual
// result in the driver. This also works with hidden pages and suspended rAF.
export async function until(
  page,
  predicate,
  param,
  { timeout = 30000, polling = 80 } = {},
) {
  const deadline = performance.now() + timeout;
  do {
    const result = await page.evaluate(predicate, param);
    if (result) return result;
    await delay(polling);
  } while (performance.now() < deadline);
  throw Error("Condição pendente após " + timeout + " ms: " + predicate);
}
