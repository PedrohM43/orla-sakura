// Optional strict profile. Narrow font probes without changing page CSS.
if (globalThis.FontFaceSet) {
  const original = FontFaceSet.prototype.check;
  FontFaceSet.prototype.check = function (font: string, text?: string) {
    if (
      !/\b(arial|times new roman|courier new|serif|sans-serif|monospace|system-ui|cursive|fantasy)\b/i.test(
        font,
      )
    )
      return false;
    return original.call(this, font, text);
  };
}
const Native = Intl.DateTimeFormat;
const zone = (args: unknown[]) => [
  args[0],
  { timeZone: "UTC", ...(args[1] as object) },
];
Intl.DateTimeFormat = new Proxy(Native, {
  apply: (target, obj, args) => Reflect.apply(target, obj, zone(args)),
  construct: (target, args, newTarget) =>
    Reflect.construct(target, zone(args), newTarget),
});
Date.prototype.getTimezoneOffset = function () {
  return Number.isNaN(this.getTime()) ? NaN : 0;
};
