import { browser, origin } from "./browser.mjs";
const { ctx, page } = await browser();
try {
  await page.waitForURL(origin + "index.html");
  console.log(
    await page.evaluate(async () => {
      try {
        const b = await (
          await fetch(
            chrome.runtime.getURL("model/bergamot-translator-worker.wasm"),
          )
        ).arrayBuffer();
        const w = await WebAssembly.compile(b);
        return { wasm: WebAssembly.Module.exports(w).length > 0 };
      } catch (e) {
        return String(e);
      }
    }),
  );
} finally {
  await ctx.close();
}
