// SPDX-License-Identifier: GPL-3.0-or-later
// Orla modification, 2026-12-29. This code runs in uBO's split persistent
// background page, before uBO reads settings. Inherit the user's lists and
// choices, never counters or changes from an off-the-record session.
if (chrome.extension.inIncognitoContext) {
  function temporary(source) {
    const values = new Map();
    const removed = new Set([
      "requestStats",
      "blockedRequestCount",
      "allowedRequestCount",
    ]);
    let cleared = !source;
    return {
      QUOTA_BYTES: source?.QUOTA_BYTES,
      async get(keys = null) {
        const defaults =
          keys && typeof keys === "object" && !Array.isArray(keys) ? keys : {};
        const data = Object.assign(Object.create(null), defaults);
        const names =
          keys == null
            ? null
            : Array.isArray(keys)
              ? keys
              : typeof keys === "string"
                ? [keys]
                : Object.keys(defaults);
        if (!cleared) {
          const inherited = await source.get(keys);
          for (const [k, v] of Object.entries(inherited || {})) {
            if (!removed.has(k)) data[k] = v;
          }
        }
        for (const [k, v] of values) {
          if (!names || names.includes(k)) data[k] = structuredClone(v);
        }
        return { ...data };
      },
      async set(items) {
        for (const [key, value] of Object.entries(items)) {
          values.set(key, structuredClone(value));
        }
      },
      async remove(keys) {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          values.delete(key);
          removed.add(key);
        }
      },
      async clear() {
        cleared = true;
        values.clear();
      },
      async getBytesInUse() {
        return new TextEncoder().encode(JSON.stringify(await this.get()))
          .length;
      },
    };
  }
  vAPI.storage = temporary(vAPI.storage);
  vAPI.sessionStorage = temporary();
  if (webext.storage.sync) webext.storage.sync = temporary();
}
