//! Chrome native messaging host. Only the fixed Orla extension may initiate
//! a session. No local TCP listener, automatic registration or background sync.
mod model;
mod prompt;
mod register;

use model::{Failure, Key};
use serde_json::{Value, json};
use std::io::{self, Read, Write};
use std::sync::mpsc;
use std::time::Duration;

const ORIGIN: &str = "chrome-extension://fnhkbhnpccokhpiiemdoolfeiamefcbh/";
const MAX_INPUT: usize = 100_000;
const IDLE: Duration = Duration::from_secs(15 * 60);

fn read_frame(mut input: impl Read) -> Option<Value> {
    let mut size = [0; 4];
    input.read_exact(&mut size).ok()?;
    let size = u32::from_ne_bytes(size) as usize;
    if !(2..=MAX_INPUT).contains(&size) {
        return None;
    }
    let mut frame = vec![0; size];
    input.read_exact(&mut frame).ok()?;
    serde_json::from_slice(&frame).ok()
}

fn write_frame(mut output: impl Write, value: &Value) -> io::Result<()> {
    let bytes = serde_json::to_vec(value)?;
    if bytes.len() > 512 * 1024 {
        return Err(io::Error::other("Resposta muito longa."));
    }
    output.write_all(&(bytes.len() as u32).to_ne_bytes())?;
    output.write_all(&bytes)?;
    output.flush()
}

fn handle(
    request: &Value,
    key: &mut Option<Key>,
    prompt: impl FnOnce() -> Result<Key, Failure>,
    send: impl FnOnce(&str, &str) -> Result<Value, Failure>,
) -> Result<Value, Failure> {
    let fields = request.as_object().ok_or("input")?.len();
    match request["op"].as_str() {
        Some("probe") if fields == 1 => {
            Ok(json!({"type":"host","protocol":1,"model":model::MODEL}))
        }
        Some("connect") if fields == 1 && key.is_none() => {
            let secret = prompt()?;
            if !model::key_ok(&secret) {
                return Err("key");
            }
            *key = Some(secret);
            Ok(json!({"type":"ready","model":model::MODEL}))
        }
        Some("ask") if fields == 2 => {
            let text = request["text"].as_str().ok_or("input")?;
            let result = send(key.as_deref().ok_or("closed")?, text);
            if result == Err("denied") {
                *key = None;
            }
            result
        }
        _ => Err("input"),
    }
}

fn serve(parent: usize) -> io::Result<()> {
    let (tx, rx) = mpsc::sync_channel(0);
    std::thread::spawn(move || {
        let mut input = io::stdin().lock();
        while let Some(value) = read_frame(&mut input) {
            if tx.send(value).is_err() {
                break;
            }
        }
    });
    let mut key = None;
    while let Ok(message) = rx.recv_timeout(IDLE) {
        let response = handle(
            &message,
            &mut key,
            || prompt::prompt(parent),
            model::complete,
        )
        .unwrap_or_else(|code| json!({"type":"error","code":code}));
        write_frame(io::stdout().lock(), &response)?;
    }
    Ok(())
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        Some(ORIGIN) => {
            let parent = args
                .iter()
                .skip(1)
                .find_map(|s| s.strip_prefix("--parent-window=")?.parse::<usize>().ok())
                .unwrap_or(0);
            serve(parent)
        }
        Some(s) if s.contains("://") => std::process::exit(2),
        _ => register::cli(&args),
    };
    if let Err(e) = result {
        eprintln!("Orla Muse: {e}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn frames_are_bounded_and_native_endian() {
        let message = json!({"op":"ask","text":"á🌸"});
        let mut buf = Vec::new();
        write_frame(&mut buf, &message).unwrap();
        assert_eq!(read_frame(&buf[..]), Some(message));
        assert_eq!(read_frame(&buf[..buf.len() - 1]), None);
        assert_eq!(read_frame(&u32::MAX.to_ne_bytes()[..]), None);
        assert_eq!(read_frame(&[0u8; 4][..]), None);
    }
    #[test]
    fn consent_and_no_unexpected_fields() {
        let mut key = None;
        let no_prompt = || panic!("unexpected prompt");
        let no_send = |_: &str, _: &str| panic!("unexpected request");
        let ask = json!({"op":"ask","text":"revisto"});
        assert_eq!(handle(&ask, &mut key, no_prompt, no_send), Err("closed"));
        assert!(
            handle(
                &json!({"op":"connect","key":"test"}),
                &mut key,
                no_prompt,
                no_send
            )
            .is_err()
        );
        let connect = json!({"op":"connect"});
        assert_eq!(
            handle(&connect, &mut key, || Err("cancelled"), no_send),
            Err("cancelled")
        );
        assert!(key.is_none());
        let ready = handle(
            &connect,
            &mut key,
            || Ok(Key::new("LLM_1_fixture".into())),
            no_send,
        )
        .unwrap();
        assert_eq!(ready["type"], "ready");
        assert!(!ready.to_string().contains("fixture"));
        assert!(
            handle(
                &json!({"op":"ask","text":"test","url":"https://example.invalid"}),
                &mut key,
                no_prompt,
                no_send
            )
            .is_err()
        );
        assert_eq!(
            handle(&ask, &mut key, no_prompt, |k, t| {
                assert_eq!((k, t), ("LLM_1_fixture", "revisto"));
                Err("denied")
            }),
            Err("denied")
        );
        assert!(key.is_none());
        let identity: Value =
            serde_json::from_str(include_str!("../../extensions/identity.json")).unwrap();
        assert_eq!(
            ORIGIN,
            format!("chrome-extension://{}/", identity["id"].as_str().unwrap())
        );
    }
}
