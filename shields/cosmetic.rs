//! Data-only element hiding. The input can describe a selector, never a
//! declaration, URL to fetch, action, or script. All page changes are CSS.
use crate::{BTreeMap, BTreeSet, V, domain, json};

#[derive(Default)]
struct Scope<'a> {
    hide: BTreeSet<&'a str>,
    keep: BTreeSet<&'a str>,
    no_generic: bool,
    no_cosmetic: bool,
}

// Only a bounded subset of standard selectors. At build time do not trust
// a list to supply a rule body. Chromium ignores individual unknown selectors
// within a forgiving :is() list. Unbalanced delimiters are never emitted.
fn safe(s: &str, generic: bool) -> bool {
    if !(3..=360).contains(&s.len())
        || !s.is_ascii()
        || !s
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b".#-_[]~*|^$=\"' :()>+".contains(&c))
        || s.starts_with(['+', '>', '~', ':', '*'])
        || s.contains("..")
        || !s.contains(['.', '#', '[', '-'])
    {
        return false;
    }
    let mut at = 0;
    let mut quote = 0;
    let mut bracket = false;
    let mut depth = 0;
    let mut has = 0;
    let b = s.as_bytes();
    while at < b.len() {
        let c = b[at];
        if quote != 0 {
            if c == quote {
                quote = 0;
            }
        } else {
            match c {
                b'\'' | b'"' if bracket => quote = c,
                b'[' if !bracket => bracket = true,
                b']' if bracket => bracket = false,
                b'[' | b']' | b'\'' | b'"' => return false,
                b':' if !bracket => {
                    let name = &s[at + 1..];
                    if name.starts_with("has(") {
                        has += 1;
                        if generic || has > 1 {
                            return false;
                        }
                    } else if ![
                        "not(",
                        "is(",
                        "nth-child(",
                        "nth-of-type(",
                        "first-child",
                        "last-child",
                        "only-child",
                        "empty",
                    ]
                    .iter()
                    .any(|p| name.starts_with(p))
                    {
                        return false;
                    }
                }
                b'(' if !bracket => {
                    if depth >= 3
                        || !["has", "is", "not", "nth-child", "nth-of-type"]
                            .iter()
                            .any(|p| s[..at].ends_with(&format!(":{p}")))
                    {
                        return false;
                    }
                    depth += 1;
                }
                b')' if !bracket && depth > 0 => depth -= 1,
                b'(' | b')' => return false,
                _ => (),
            }
        }
        at += 1;
    }
    if quote != 0 || bracket || depth != 0 || s.contains("://") {
        return false;
    }
    // Avoid broad substring matching or deeply nested selectors on every site.
    !generic
        || (s.len() <= 140
            && !s.contains(['>', '+', '~', ':'])
            && (s.starts_with(['.', '#', '['])
                || [
                    "div[", "ins[", "iframe[", "aside[", "span[", "ins.", "amp-ad",
                ]
                .iter()
                .any(|t| s.starts_with(t))))
}

pub fn index(text: &str) -> (V, usize, usize) {
    let mut sites: BTreeMap<&str, Scope<'_>> = BTreeMap::new();
    let mut global = BTreeSet::new();
    let mut skipped = 0;
    for line in text
        .lines()
        .map(str::trim)
        .filter(|l| !l.starts_with(['!', '[']))
    {
        // Honor simple hostname exceptions for generic/all element hiding.
        if let Some((name, kind)) = line.strip_prefix("@@||").and_then(|v| v.split_once("^$")) {
            if domain(name) && matches!(kind, "ghide" | "generichide" | "elemhide" | "ehide") {
                let target = sites.entry(name).or_default();
                if matches!(kind, "ghide" | "generichide") {
                    target.no_generic = true;
                } else {
                    target.no_cosmetic = true;
                }
            }
            continue;
        }
        let (scope, selector, keep) = if let Some((h, s)) = line.split_once("#@#") {
            (h, s, true)
        } else if let Some((h, s)) = line.split_once("##") {
            (h, s, false)
        } else {
            continue;
        };
        let selector = selector.trim();
        if !safe(selector, scope.is_empty()) {
            skipped += 1;
            continue;
        }
        if scope.is_empty() {
            if keep {
                sites.entry("").or_default().keep.insert(selector);
            } else {
                global.insert(selector);
            }
            continue;
        }
        let names: Vec<_> = scope.split(',').collect();
        let positive = names.iter().any(|h| !h.starts_with('~'));
        if scope.len() > 8192
            || names.len() > 200
            || names
                .iter()
                .any(|h| !domain(h.strip_prefix('~').unwrap_or(h)))
            || (keep && names.iter().any(|h| h.starts_with('~')))
            || (!positive && !safe(selector, true))
        {
            skipped += 1;
            continue;
        }
        if !positive {
            global.insert(selector);
        }
        for host in names {
            let entry = sites
                .entry(host.strip_prefix('~').unwrap_or(host))
                .or_default();
            if keep || host.starts_with('~') {
                entry.keep.insert(selector);
            } else {
                entry.hide.insert(selector);
            }
        }
    }
    let mut map = BTreeMap::new();
    let mut count = global.len();
    for (name, entry) in sites {
        count += entry.hide.len();
        map.insert(
            name.to_ascii_lowercase(),
            json!([entry.hide, entry.keep, entry.no_generic, entry.no_cosmetic]),
        );
    }
    (json!({"generic":global,"sites":map}), count, skipped)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scopes_and_exceptions() {
        let (data, _, _) = index(
            "##.publi\nnews.test,obra.test##.sponsor\nnews.test#@#.publi\n@@||safe.test^$generichide\n~read.test##.adblock\nexample.test##div[data-ad-slot]:has(> .sponsor)",
        );
        assert_eq!(data["generic"], json!([".adblock", ".publi"]));
        assert_eq!(data["sites"]["news.test"][1], json!([".publi"]));
        assert_eq!(data["sites"]["obra.test"][0], json!([".sponsor"]));
        assert_eq!(data["sites"]["read.test"][1], json!([".adblock"]));
        assert_eq!(data["sites"]["safe.test"][2], true);
        assert!(data["sites"]["example.test"][0].as_array().unwrap().len() == 1);
    }
    #[test]
    fn no_scriptlets_declarations_or_broken_selectors() {
        for bad in [
            "+js(foo)",
            ".ad:style(display:block)",
            ".ad{color:red}",
            ".x){}",
            "body",
            "[title='a]",
            "a:visited",
            ":has(.x)",
            ".x,body",
            "*",
            ".a[style*='url(//evil)']{display:none}",
            ".ad:has(.x:has(.x))",
        ] {
            assert!(!safe(bad, false), "{bad}");
        }
        assert!(safe("[data-ad-slot]", true));
        assert!(safe("ytd-ad-slot-renderer", false));
        assert!(!safe(".box:has(.ads)", true));
    }
}
