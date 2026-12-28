let gestureOrigin: number[] | undefined;
let suppress = false;
window.addEventListener(
  "mousedown",
  (e) => {
    gestureOrigin =
      e.isTrusted && e.button === 2 ? [e.clientX, e.clientY] : undefined;
    suppress = false;
  },
  true,
);
window.addEventListener(
  "mouseup",
  (e) => {
    if (!gestureOrigin || e.button !== 2 || !e.isTrusted) return;
    const dx = e.clientX - gestureOrigin[0],
      dy = e.clientY - gestureOrigin[1];
    gestureOrigin = undefined;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 72) return;
    suppress = true;
    const direction =
      Math.abs(dx) > Math.abs(dy)
        ? dx < 0
          ? "left"
          : "right"
        : dy > 0
          ? "down"
          : "up";
    void chrome.runtime
      .sendMessage({ cmd: "gesture", direction })
      .then((action) => {
        if (action === "back") history.back();
        if (action === "forward") history.forward();
        if (action === "reload") location.reload();
        if (action === "top" || action === "bottom")
          scrollTo({
            top: action === "top" ? 0 : document.documentElement.scrollHeight,
            behavior: "smooth",
          });
      })
      .catch(() => {});
  },
  true,
);
window.addEventListener(
  "contextmenu",
  (e) => {
    if (suppress) e.preventDefault();
  },
  true,
);
