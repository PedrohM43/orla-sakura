//! Compile a conservative subset of ABP into Chromium's native request matcher.
//! Unknown modifiers invalidate the entire line; dropping them can widen a block.
use flate2::read::GzDecoder;
use serde_json::{Value as V, json};
mod cosmetic;
use std::{
    collections::{BTreeMap, BTreeSet},
    env, fs,
    io::Read,
    path::Path,
};

fn domain(s: &str) -> bool {
    s.contains('.')
        && s.len() <= 253
        && s.split('.').all(|p| {
            !p.is_empty()
                && p.len() <= 63
                && !p.starts_with('-')
                && !p.ends_with('-')
                && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
}
fn resource(s: &str) -> Option<&'static str> {
    Some(match s {
        "image" => "image",
        "xmlhttprequest" | "xhr" => "xmlhttprequest",
        "script" => "script",
        "media" => "media",
        "stylesheet" | "css" => "stylesheet",
        "subdocument" | "frame" => "sub_frame",
        "font" => "font",
        "ping" | "beacon" => "ping",
        "websocket" => "websocket",
        "other" => "other",
        "object" => "object",
        _ => return None,
    })
}
fn parse(line: &str) -> Option<V> {
    if line.is_empty()
        || line.starts_with(['!', '[', '#'])
        || line.contains('#')
        || !line.is_ascii()
        || line.contains(char::is_whitespace)
    {
        return None;
    }
    let allow = line.starts_with("@@");
    let (pat, flags) = line
        .strip_prefix("@@")
        .unwrap_or(line)
        .split_once('$')
        .unwrap_or((line.strip_prefix("@@").unwrap_or(line), ""));
    if pat.is_empty()
        || pat.len() > 900
        || (pat.starts_with('/') && pat.ends_with('/'))
        || pat == "*"
        || pat.starts_with("||*")
        || pat.contains('\\')
        || pat.starts_with("|||")
        || pat.ends_with("||")
        || pat.trim_matches('|').contains('|')
    {
        return None;
    }
    let mut cond = json!({"urlFilter":pat});
    let mut yes = BTreeSet::new();
    let mut no = BTreeSet::new();
    let mut priority = if allow { 20 } else { 10 };
    for opt in flags.split(',').filter(|x| !x.is_empty()) {
        match opt {
            "third-party" | "3p" | "~1p" if cond.get("domainType").is_none() => {
                cond["domainType"] = json!("thirdParty")
            }
            "~third-party" | "1p" | "~3p" if cond.get("domainType").is_none() => {
                cond["domainType"] = json!("firstParty")
            }
            "important" if !allow => priority = 22,
            "match-case" => cond["isUrlFilterCaseSensitive"] = json!(true),
            _ if opt.starts_with("domain=") || opt.starts_with("from=") => {
                if cond.get("initiatorDomains").is_some()
                    || cond.get("excludedInitiatorDomains").is_some()
                {
                    return None;
                }
                let (mut inc, mut exc) = (BTreeSet::new(), BTreeSet::new());
                for d in opt.split_once('=')?.1.split('|') {
                    let addr = d.strip_prefix('~').unwrap_or(d);
                    if !domain(addr) {
                        return None;
                    }
                    if d.starts_with('~') {
                        exc.insert(addr);
                    } else {
                        inc.insert(addr);
                    }
                }
                if !inc.is_empty() {
                    cond["initiatorDomains"] = json!(inc);
                }
                if !exc.is_empty() {
                    cond["excludedInitiatorDomains"] = json!(exc);
                }
            }
            _ if opt.starts_with('~') => {
                no.insert(resource(&opt[1..])?);
            }
            _ => {
                yes.insert(resource(opt)?);
            }
        }
    }
    if !yes.is_empty() {
        yes.retain(|x| !no.contains(x));
        if yes.is_empty() {
            return None;
        }
        cond["resourceTypes"] = json!(yes);
    } else if !no.is_empty() {
        no.insert("main_frame");
        cond["excludedResourceTypes"] = json!(no);
    }
    Some(
        json!({"priority":priority,"action":{"type":if allow{"allow"}else{"block"}},"condition":cond}),
    )
}
// Group only complete DNS anchors with identical modifiers. Chromium's
// requestDomains also recognizes a DNS root dot, as it already does for
// unconditional hosts. Never reinterpret paths, exceptions, IPs, or case rules.
fn conditional_domain(rule: &V) -> Option<&str> {
    let condition = &rule["condition"];
    if rule["action"]["type"] != "block" || condition.get("isUrlFilterCaseSensitive").is_some() {
        return None;
    }
    let name = condition["urlFilter"]
        .as_str()?
        .strip_prefix("||")?
        .strip_suffix('^')?;
    let suffix = name.rsplit('.').next()?;
    if !domain(name) || !suffix.bytes().any(|c| c.is_ascii_alphabetic()) || suffix.starts_with("0x")
    {
        return None;
    }
    Some(name)
}
fn disabled_lines(text: &str) -> BTreeSet<String> {
    text.lines()
        .filter_map(|s| {
            if s.starts_with(['!', '[']) || s.contains('#') {
                return None;
            }
            let (pat, options) = s.trim().split_once('$')?;
            if !options.split(',').any(|s| s == "badfilter") {
                return None;
            }
            let retained = options
                .split(',')
                .filter(|s| *s != "badfilter")
                .collect::<Vec<_>>()
                .join(",");
            Some(if retained.is_empty() {
                pat.to_string()
            } else {
                format!("{pat}${retained}")
            })
        })
        .collect()
}
fn compile(text: &str) -> (Vec<V>, usize, usize) {
    let mut rules = vec![];
    let mut hosts = BTreeSet::new();
    let mut conditional: BTreeMap<String, (V, BTreeSet<String>)> = BTreeMap::new();
    let mut skipped = 0;
    let mut seen = BTreeSet::new();
    let disabled = disabled_lines(text);
    for l in text.lines().map(str::trim) {
        if l.is_empty() || l.starts_with(['!', '[']) || !seen.insert(l) || disabled.contains(l) {
            continue;
        }
        if let Some(d) = l
            .strip_prefix("||")
            // Retain just the subresource part of an exact $all host.
            // Do not inherit document or popup blocking from ad lists.
            .and_then(|s| s.strip_suffix('^').or_else(|| s.strip_suffix("^$all")))
            .filter(|x| domain(x))
        {
            hosts.insert(d);
        } else if let Some(mut v) = parse(l) {
            if let Some(name) = conditional_domain(&v).map(str::to_ascii_lowercase) {
                v["condition"].as_object_mut().unwrap().remove("urlFilter");
                conditional
                    .entry(v.to_string())
                    .or_insert_with(|| (v, BTreeSet::new()))
                    .1
                    .insert(name);
            } else {
                rules.push(v);
            }
        } else {
            skipped += 1;
        }
    }
    for (base, names) in conditional.into_values() {
        for chunk in names.iter().collect::<Vec<_>>().chunks(512) {
            let mut rule = base.clone();
            rule["condition"]["requestDomains"] = json!(chunk);
            rules.push(rule);
        }
    }
    for chunk in hosts.iter().collect::<Vec<_>>().chunks(512) {
        rules.push(
            json!({"priority":10,"action":{"type":"block"},"condition":{"requestDomains":chunk}}),
        );
    }
    for (i, r) in rules.iter_mut().enumerate() {
        r["id"] = json!(i + 1);
    }
    (rules, hosts.len(), skipped)
}
// Only class and ID selectors. Do not pass style bodies, pseudo-classes,
// wildcard selectors, network URLs or other list-supplied CSS to the engine.
fn cosmetics(text: &str) -> (String, usize) {
    let exceptions: BTreeSet<&str> = text
        .lines()
        .filter_map(|s| s.split_once("#@#").map(|(_, sel)| sel))
        .collect();
    let filters: BTreeSet<&str> = text
        .lines()
        .filter_map(|s| s.strip_prefix("##"))
        .filter(|s| {
            if exceptions.contains(s) || !s.starts_with(['.', '#']) || s.len() < 4 || s.len() > 120
            {
                return false;
            }
            let mut chars = s[1..].bytes();
            matches!(chars.next(), Some(b'a'..=b'z' | b'A'..=b'Z' | b'_'))
                && chars.all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
        })
        .collect();
    let mut result = String::new();
    for group in filters.iter().copied().collect::<Vec<_>>().chunks(128) {
        result.push_str(&group.join(","));
        result.push_str("{display:none!important}\n");
    }
    (result, filters.len())
}
// Only plain domain anchors are accepted for the threat feed. It cannot
// supply allow rules, CSS, redirects or scripts. Restrict to resource loads.
fn threat_rules(text: &str) -> (Vec<V>, usize) {
    let names: BTreeSet<&str> = text
        .lines()
        .filter_map(|line| {
            line.trim()
                .strip_prefix("||")?
                .strip_suffix('^')
                .filter(|s| domain(s))
        })
        .collect();
    let rules = names.iter().copied().collect::<Vec<_>>().chunks(512).enumerate()
      .map(|(i, group)|json!({"id":i+1,"priority":200,"action":{"type":"block"},
        "condition":{"requestDomains":group,"resourceTypes":["main_frame","sub_frame","xmlhttprequest","script","object","websocket","other"]}}))
      .collect();
    (rules, names.len())
}
// Resolve only simple conditions that describe the local filtering engine.
// Unknown predicates (including compound expressions) skip both branches.
// Scriptlets, replacement resources and remote includes are not executed.
fn static_lines(text: &str) -> String {
    let mut result = String::new();
    let mut stack = Vec::new();
    let mut active = true;
    for row in text.lines().map(str::trim) {
        if let Some(expr) = row.strip_prefix("!#if") {
            let expr = expr.trim();
            let (name, negated) = expr.strip_prefix('!').map_or((expr, false), |t| (t, true));
            let known = match name {
                "env_chromium" => Some(true),
                "env_mobile" | "env_safari" | "env_firefox" | "cap_html_filtering"
                | "cap_ipaddress" => Some(false),
                _ => None,
            }
            .map(|b| b != negated);
            stack.push((active, known));
            active = active && known == Some(true);
        } else if row == "!#else" {
            if let Some((parent, condition)) = stack.last_mut() {
                active = *parent && condition.take() == Some(false);
            }
        } else if row.starts_with("!#elif") || row.starts_with("!#else ") {
            if let Some((_, condition)) = stack.last_mut() {
                *condition = None;
                active = false;
            }
        } else if row.starts_with("!#endif") {
            if let Some((parent, _)) = stack.pop() {
                active = parent;
            }
        } else if active && !row.starts_with("!#") && row.len() <= 16384 {
            result.push_str(row);
            result.push('\n');
        }
    }
    result
}
fn read_list(name: &str) -> String {
    let mut text = String::new();
    GzDecoder::new(fs::File::open(format!("shields/lists/{name}.txt.gz")).unwrap())
        .take(16 * 1024 * 1024)
        .read_to_string(&mut text)
        .unwrap();
    assert!(text.len() < 16 * 1024 * 1024);
    static_lines(&text)
}
// Separate exact cross-list cancellations before domain batching. These
// originals are enabled only if the user turns uAssets off and still uses
// their source list. Personal, built-in and threat rules are independent.
fn separate_fixes(source: &str, fixes: &BTreeSet<String>) -> (String, String) {
    let own = disabled_lines(source);
    let mut active = String::new();
    let mut standalone = String::new();
    for row in source.lines() {
        let out = if fixes.contains(row) && !own.contains(row) {
            &mut standalone
        } else {
            &mut active
        };
        out.push_str(row);
        out.push('\n');
    }
    (active, standalone)
}
fn main() {
    let dir = env::args_os().nth(1).expect("orla-filter OUT_DIR");
    let out = Path::new(&dir);
    fs::create_dir_all(out).unwrap();
    let mut summary = json!({});
    let mut selectors = json!({});
    let mut allows = json!({});
    let mut total = 0;
    let fixes = disabled_lines(&read_list("community"));
    for name in [
        "ads",
        "privacy",
        "threat",
        "portuguese",
        "community",
        "regional",
        "servers",
    ] {
        let text = read_list(name);
        let (text, standalone) = match name {
            "community" | "threat" => (text, String::new()),
            _ => separate_fixes(&text, &fixes),
        };
        let (rules, domains, skipped) = if name == "threat" {
            let (r, n) = threat_rules(&text);
            (
                r,
                n,
                text.lines()
                    .filter(|s| !s.starts_with('!') && !s.is_empty())
                    .count()
                    .saturating_sub(n),
            )
        } else {
            compile(&text)
        };
        let version = text.lines().find(|s| s.starts_with("! Version:"));
        let updated = text
            .lines()
            .find_map(|row| {
                row.strip_prefix("! TimeUpdated: ")
                    .or_else(|| row.strip_prefix("!Last modified:"))
                    .map(str::trim)
            })
            .or(version);
        summary[name] = json!({"rules":rules.len(),"hosts":domains,"skipped":skipped,"version":version,"updated":updated});
        if !standalone.is_empty() {
            let (regular, n, _) = compile(&standalone);
            if !regular.is_empty() {
                let id = format!("{name}_standalone");
                total += regular.len();
                let exceptions: Vec<_> = regular
                    .iter()
                    .filter(|r| r["action"]["type"] == "allow")
                    .map(|r| &r["id"])
                    .collect();
                allows[&id] = json!(exceptions);
                summary[name]["standalone"] =
                    json!({"rules":regular.len(),"hosts":n,"exceptions":exceptions.len()});
                fs::write(
                    out.join(format!("{id}.json")),
                    serde_json::to_vec(&regular).unwrap(),
                )
                .unwrap();
            }
        }
        total += rules.len();
        let allow: Vec<_> = rules
            .iter()
            .filter(|r| r["action"]["type"] == "allow")
            .map(|r| &r["id"])
            .collect();
        allows[name] = json!(allow);
        summary[name]["exceptions"] = json!(allow.len());
        if name != "threat" && name != "servers" {
            let (index, count, dropped) = cosmetic::index(&text);
            summary[name]["visual"] = json!(count);
            summary[name]["visualSkipped"] = json!(dropped);
            summary[name]["generic"] = json!(index["generic"].as_array().unwrap().len());
            summary[name]["sites"] = json!(index["sites"].as_object().unwrap().len());
            selectors[name] = index;
        }
        if name == "ads" {
            let (css, count) = cosmetics(&text);
            summary[name]["cosmetic"] = json!(count);
            fs::write(out.join("cosmetic.css"), css).unwrap();
        }
        fs::write(
            out.join(format!("{name}.json")),
            serde_json::to_vec(&rules).unwrap(),
        )
        .unwrap();
    }
    assert!(total <= 29950, "Exceeded static DNR budget");
    fs::write(
        out.join("visual.json"),
        serde_json::to_vec(&selectors).unwrap(),
    )
    .unwrap();
    fs::write(out.join("allow.json"), serde_json::to_vec(&allows).unwrap()).unwrap();
    println!("{summary}");
    fs::write(
        out.join("summary.json"),
        serde_json::to_vec_pretty(&summary).unwrap(),
    )
    .unwrap();
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn community_can_cancel_a_specific_site_exception_and_a_domain_block() {
        let input = "@@||ad.example^$script\n@@||ad.example^$image\n||ad2.example^\n||ad3.example^";
        let fixes = disabled_lines(
            "@@||ad.example^$script,badfilter\n||ad2.example^$badfilter\n! ||ad3.example^$badfilter",
        );
        let (active, standalone) = separate_fixes(input, &fixes);
        assert_eq!(active, "@@||ad.example^$image\n||ad3.example^\n");
        assert_eq!(standalone, "@@||ad.example^$script\n||ad2.example^\n");
        assert_eq!(compile(&standalone).0.len(), 2);
    }
    #[test]
    fn all_hosts_do_not_change_top_level_navigations() {
        let (rules, hosts, _) =
            compile("||ads.example^$all\n||invalid.example^$all,unknown\n@@||exclude.example^$all");
        assert_eq!(hosts, 1);
        assert_eq!(rules.len(), 1);
        assert_eq!(
            rules[0]["condition"],
            json!({"requestDomains":["ads.example"]})
        );
    }
    #[test]
    fn additional_filters_keep_their_scope() {
        let body = static_lines(
            "!#if env_a\n||a.test^\n!#else\n||b.test^\n!#endif\n||c.test^$from=blog.test|~id.blog.test,1p,xhr,important\n||x.test^\n||x.test^$badfilter",
        );
        let (rules, _, _) = compile(&body);
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0]["priority"], 22);
        assert_eq!(
            rules[0]["condition"]["initiatorDomains"],
            json!(["blog.test"])
        );
        assert_eq!(
            rules[0]["condition"]["excludedInitiatorDomains"],
            json!(["id.blog.test"])
        );
        assert_eq!(rules[0]["condition"]["domainType"], "firstParty");
        assert!(parse("||bad.test^$domain=a.test,from=b.test").is_none());
        assert!(parse("@@||bad.test^$important").is_none());
    }
    #[test]
    fn only_known_platform_branches_are_used() {
        let text = "!#if cap_html_filtering\nhtml\n!#else\nplain\n!#if env_chromium\nchromium\n!#else\nother\n!#endif\n!#endif\n!#if !env_mobile\ndesktop\n!#endif\n!#if env_chromium && unknown\nx\n!#else\ny\n!#endif\n!#include remote.txt\nend";
        assert_eq!(static_lines(text), "plain\nchromium\ndesktop\nend\n");
    }
    #[test]
    fn threat_feed_cannot_inject_rules() {
        let (rules, count) = threat_rules(
            "||bad.example^\n@@||except.example^\n! comment\n||*.invalid^\n||good.example^$redirect=x\n||bad.example^",
        );
        assert_eq!(count, 1);
        assert_eq!(rules[0]["priority"], 200);
        assert_eq!(rules[0]["condition"]["requestDomains"][0], "bad.example");
    }
    #[test]
    fn cosmetics_are_bounded() {
        let (css, n) = cosmetics(
            "###myAd\n##.advert\nsite.com#@#.advert\n##.foo{background:url(https://example.com)}\n##.other+div",
        );
        assert_eq!(css, "#myAd{display:none!important}\n");
        assert_eq!(n, 1);
    }
    #[test]
    fn restricts_initiator() {
        let r = parse("||ad.example^$script,3p,domain=news.test|~cdn.news.test").unwrap();
        assert_eq!(r["condition"]["domainType"], "thirdParty");
        assert_eq!(
            r["condition"]["excludedInitiatorDomains"][0],
            "cdn.news.test"
        );
        assert_eq!(r["condition"]["resourceTypes"][0], "script");
    }
    #[test]
    fn rejects_unsupported() {
        for s in [
            "example.org##.ad",
            "@@||a.test^$document",
            "||cdn.test^$badfilter",
            "||ads.test^$domain=*.foo.com",
            "/regex/",
            "! foo",
        ] {
            assert!(parse(s).is_none(), "{s}");
        }
    }
    #[test]
    fn stable_and_specific() {
        let (r, n, _) = compile("||ad.example^\n||ad.example^\n@@||ad.example/ok$script\n");
        assert_eq!(n, 1);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0]["action"]["type"], "allow");
        assert_eq!(r[1]["condition"]["requestDomains"][0], "ad.example");
    }
    #[test]
    fn conditional_batching_keeps_party_type_and_exceptions() {
        let (rules, hosts, skipped) = compile(concat!(
            "||a.example^$3p,script,domain=news.test|~cdn.news.test\n",
            "||b.example^$domain=news.test|~cdn.news.test,script,third-party\n",
            "||a.example^$1p,image\n||a.example^$3p,image\n",
            "@@||a.example^$3p\n||a.example^$match-case,script\n",
            "||a.example/track*$3p\n||ad-*.example^$3p\n||127.0.0.1^$3p\n",
            "||ad.example^$unsupported\n"
        ));
        assert_eq!((rules.len(), hosts, skipped), (8, 0, 1));
        let anchors: Vec<&V> = rules
            .iter()
            .map(|r| &r["condition"])
            .filter(|r| r.get("requestDomains").is_some())
            .collect();
        assert_eq!(anchors.len(), 3);
        let combined = anchors
            .iter()
            .find(|r| r["requestDomains"] == json!(["a.example", "b.example"]))
            .unwrap();
        assert_eq!(combined["initiatorDomains"], json!(["news.test"]));
        assert_eq!(
            combined["excludedInitiatorDomains"],
            json!(["cdn.news.test"])
        );
        assert_eq!(combined["resourceTypes"], json!(["script"]));
        assert_eq!(combined["domainType"], "thirdParty");
        assert_eq!(
            anchors
                .iter()
                .filter(|r| r["domainType"] == "firstParty")
                .count(),
            1
        );
        assert_eq!(rules[0]["action"]["type"], "allow");
        assert_eq!(rules[1]["condition"]["isUrlFilterCaseSensitive"], true);
        for r in &rules[..5] {
            assert!(r["condition"]["urlFilter"].is_string());
        }
    }
    #[test]
    fn conditional_batches_are_bounded_and_reproducible() {
        let lines: Vec<String> = (0..1025).map(|i| format!("||d{i}.example^$3p")).collect();
        let (rules, _, _) = compile(&lines.join("\n"));
        assert_eq!(rules.len(), 3);
        assert_eq!(
            rules[0]["condition"]["requestDomains"]
                .as_array()
                .unwrap()
                .len(),
            512
        );
        assert_eq!(
            rules[2]["condition"]["requestDomains"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert_eq!(
            rules,
            compile(&lines.into_iter().rev().collect::<Vec<_>>().join("\n")).0
        );
    }
}
