// Local startup document, with no network access or extension privileges.
// Changes to its title wake the tabs listener after Chromium has registered
// the unpacked extension. Only the extension can perform the handoff.
if (window === window.top && location.protocol === "file:") {
  [180, 480, 950, 1600, 2700, 4400, 7000].forEach((delay, index) => {
    setTimeout(() => {
      document.title = "Iniciando" + ".".repeat((index % 3) + 1) + " · Orla";
    }, delay);
  });
  setTimeout(() => {
    document.querySelector("#progress").hidden = true;
    document.querySelector("section").hidden = false;
  }, 9000);
  document
    .querySelector("button")
    .addEventListener("click", () => location.reload());
}
