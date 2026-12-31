// SPDX-License-Identifier: GPL-3.0-or-later
// Internal, non-web-accessible page used only by the one-time Windows setup.
// Chromium otherwise removes a temporary unpacked install on shutdown. Let
// it finish a regular extension reload before the normal launcher takes over.
if (
  self === top &&
  !chrome.extension.inIncognitoContext &&
  navigator.userAgent.includes("HeadlessChrome/") &&
  document.visibilityState === "hidden"
) {
  chrome.extension.isAllowedIncognitoAccess((ready) => {
    if (ready) chrome.runtime.reload();
  });
}
