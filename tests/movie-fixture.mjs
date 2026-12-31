// A deterministic local video for the player and focus tests. No network media.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { railButton } from "./pane-controls.mjs";

// Check actual playback on the receiver. The generated clip alternates
// between two shades of violet in the top-left 10 × 10 source pixels.
// Sample inside that marker even when the compact viewer scales 640 to 160.
export async function movingPicture(page, settled = false) {
  const session = await page.context().newCDPSession(page);
  const end = performance.now() + 8500;
  const shades = [];
  try {
    while (performance.now() < end) {
      const { root } = await session.send("DOM.getDocument", {
        depth: -1,
        pierce: true,
      });
      const pending = [root];
      while (pending.length) {
        const n = pending.pop();
        pending.push(...(n.children || []), ...(n.shadowRoots || []));
        const attrs = n.attributes || [];
        if (n.nodeName !== "CANVAS" || !attrs.includes("film")) continue;
        const { object } = await session.send("DOM.resolveNode", {
          nodeId: n.nodeId,
        });
        try {
          const { result } = await session.send("Runtime.callFunctionOn", {
            objectId: object.objectId,
            functionDeclaration: `function () {
              const r = this.getBoundingClientRect();
              if (this.width <= 1 || !r.width || !r.height) return null;
              const col = Math.floor(4 * this.width / 640);
              const row = Math.floor(4 * this.height / 360);
              const red = this.getContext('2d').getImageData(col, row, 1, 1).data[0];
              const dragging = this.getRootNode().host?.classList.contains("moving-player");
              const clock = this.getRootNode().querySelector(".clock")?.textContent;
              return { red, x:r.x, y:r.y, w:r.width, h:r.height, dragging, clock };
            }`,
            returnByValue: true,
          });
          if (result.value?.red > 50 && !(settled && result.value.dragging)) {
            shades.push(result.value.red);
            if (Math.max(...shades) - Math.min(...shades) > 35)
              return result.value;
          }
        } finally {
          await session.send("Runtime.releaseObject", {
            objectId: object.objectId,
          });
        }
      }
      await wait(83);
    }
    assert.fail("Vídeo sem movimento na página ativa: " + shades.slice(-12));
  } finally {
    await session.detach();
  }
}
export async function send(page) {
  await page.locator("#layer").click({ button: "right" });
  await railButton(page, "Enviar para o Orla Player");
}

export async function newClip(ctx, movie, page) {
  const clip = page ?? (await ctx.newPage());
  await clip.goto(movie);
  await clip.bringToFront();
  await railButton(clip, "Orla Player", false);
  await clip.evaluate(async () => {
    const film = document.querySelector("video");
    film.muted = true;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const gc = canvas.getContext("2d");
    const stream = canvas.captureStream(24);
    const [track] = stream.getVideoTracks();
    const chunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8",
    });
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = reject;
    });
    recorder.start();
    for (let i = 0; i < 55; i++) {
      const sky = gc.createLinearGradient(0, 0, 0, 270);
      sky.addColorStop(0, "#504593");
      sky.addColorStop(0.58, "#ed889e");
      sky.addColorStop(1, "#ffd89c");
      gc.fillStyle = sky;
      gc.fillRect(0, 0, 640, 360);
      gc.fillStyle = i % 12 < 6 ? "#572566" : "#ac75e9";
      gc.fillRect(0, 0, 10, 10);
      gc.fillStyle = "#fff2bc";
      gc.beginPath();
      gc.arc(416, 168, 60, 0, Math.PI * 2);
      gc.fill();
      for (let ridge = 0; ridge < 3; ridge++) {
        gc.fillStyle = ["#a35985", "#603f74", "#382d55"][ridge];
        gc.beginPath();
        gc.moveTo(0, 360);
        for (let x = 0; x <= 640; x += 4) {
          const t = x + i * (ridge + 1);
          const z =
            185 +
            ridge * 48 +
            28 * Math.sin(t * 0.015 + ridge * 2.9) +
            9 * Math.sin(t * 0.055) +
            3 * Math.sin(t * 0.19);
          gc.lineTo(x, z);
        }
        gc.lineTo(640, 360);
        gc.fill();
      }
      gc.fillStyle = "#221f3e";
      gc.fillRect(0, 294, 640, 12);
      for (let x = 0; x < 640; x += 96) gc.fillRect(x, 299, 11, 61);
      for (let k = 0; k < 6; k++) {
        const x = ((i * 12 + 113 * k) % 678) - 104;
        gc.fillStyle = "#292541";
        gc.fillRect(x, 254, 110, 39);
        gc.fillStyle = "#ffc7a0";
        for (let j = 0; j < 5; j++) gc.fillRect(x + 8 + 20 * j, 260, 13, 14);
      }
      // Some headless software compositors skip automatic capture if a
      // canvas never gets attached to the page. Send each painted frame.
      track.requestFrame();
      await new Promise((resolve) => setTimeout(resolve, 45));
    }
    recorder.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    window.localClip = new Blob(chunks, { type: "video/webm" });
    if (!window.localClip.size)
      throw new Error("A captura local não produziu quadros.");
    film.src = URL.createObjectURL(window.localClip);
    try {
      await film.play();
    } catch (error) {
      throw new Error(
        "Falha no clipe de teste (" +
          window.localClip.size +
          " bytes, " +
          document.visibilityState +
          "): " +
          (film.error?.message || error.message),
      );
    }
    const markers = film.addTextTrack("chapters", "Viagem", "pt");
    markers.mode = "hidden";
    markers.addCue(new VTTCue(0, 1, "A estação"));
    markers.addCue(new VTTCue(1, 2.1, "O pôr do sol"));
    markers.mode = "disabled";
    document.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      document.body.dataset.original = "yes";
    });
  });
  return clip;
}
