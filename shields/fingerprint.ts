// MAIN world. No access to extension APIs or private data. Native protections
// complement these compatibility shims, which cannot protect every JS realm.
function getter(proto: object, name: string, value: unknown) {
  if (name in proto)
    try {
      Object.defineProperty(proto, name, {
        get: () => value,
        enumerable: true,
        configurable: true,
      });
    } catch {}
}
getter(Navigator.prototype, "hardwareConcurrency", 4);
getter(Navigator.prototype, "deviceMemory", 4);
getter(Navigator.prototype, "globalPrivacyControl", true);
const ua = (navigator as any).userAgentData;
if (ua?.getHighEntropyValues) {
  const proto = Object.getPrototypeOf(ua);
  const original = proto.getHighEntropyValues;
  proto.getHighEntropyValues = async function (hints: string[]) {
    const info = await original.call(this, []);
    for (const item of hints)
      if (
        [
          "architecture",
          "model",
          "bitness",
          "platformVersion",
          "uaFullVersion",
        ].includes(item)
      )
        info[item] = "";
    if (hints.includes("fullVersionList")) info.fullVersionList = info.brands;
    return info;
  };
}
for (const target of [
  window.WebGLRenderingContext,
  window.WebGL2RenderingContext,
]) {
  if (!target) continue;
  const original = target.prototype.getParameter;
  target.prototype.getParameter = function (key: number) {
    if (key === 37445) return "WebKit";
    if (key === 37446) return "WebKit WebGL";
    return original.call(this, key);
  };
}
if (globalThis.OfflineAudioContext) {
  const original = OfflineAudioContext.prototype.startRendering;
  OfflineAudioContext.prototype.startRendering = async function () {
    const buffer = await original.call(this);
    // Reduce precision of offline audio only. Never touch microphone data.
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      const floats = buffer.getChannelData(i);
      for (let n = 0; n < floats.length; n++)
        floats[n] = Math.round(floats[n] * 65536) / 65536;
    }
    return buffer;
  };
}
