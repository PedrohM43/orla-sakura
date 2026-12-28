export const keys = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
  "utm_name",
  "utm_reader",
  "utm_referrer",
  "utm_brand",
  "utm_social",
  "utm_social-type",
  "utm_source_platform",
  "utm_creative_format",
  "utm_marketing_tactic",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "twclid",
  "igshid",
  "gbraid",
  "wbraid",
  "ttclid",
  "_hsenc",
  "_hsmi",
  "yclid",
  "srsltid",
  "vero_id",
  "mkt_tok",
  "li_fat_id",
  "epik",
  "irclickid",
  "gad_source",
  "gad_campaignid",
];
const tracking = new Set(keys);
export const signed =
  "[?&](x-amz-signature|x-goog-signature|signature|sig|token|oauth_signature|samlrequest|samlresponse|code|access_token)=";
const sensitive = new RegExp(signed, "i");
export function strip(input: string) {
  if (!/^https?:\/\//i.test(input) || sensitive.test(input)) return input;
  const hash = input.indexOf("#"),
    end = hash < 0 ? input.length : hash,
    q = input.indexOf("?");
  if (q < 0 || q >= end) return input;
  const params = input.slice(q + 1, end).split("&");
  const filtered = params.filter((pair) => {
    try {
      const key = decodeURIComponent(pair.split("=", 1)[0]).toLowerCase();
      return !tracking.has(key) && !key.startsWith("utm_");
    } catch {
      return true;
    }
  });
  return params.length === filtered.length
    ? input
    : input.slice(0, q) +
        (filtered.length ? "?" + filtered.join("&") : "") +
        input.slice(end);
}
