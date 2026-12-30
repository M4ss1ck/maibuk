use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

use flate2::read::GzDecoder;
use tinyasr::{Event, Files, Models, Options, Session, Word};

use crate::dictation::engine::lines::{elapsed_ms, Lines};
use crate::dictation::engine::SpeechEngine;
use crate::dictation::protocol::{DictationError, DictationEvent, ErrorCode, ModelSpec};

const THREADS: usize = 2;
const BEAM: usize = 4;
const CHUNK_SAMPLES: usize = 1_600;

#[derive(Default)]
pub struct TinyAsrEngine {
    session: Option<LiveSession>,
    models: Option<Arc<Models>>,
    language: String,
    pending: Vec<f32>,
    lines: Lines,
}

struct LiveSession {
    session: Session<'static>,
    _models: Arc<Models>,
}

unsafe impl Send for LiveSession {}

impl LiveSession {
    fn new(models: &Arc<Models>, language: &str) -> Result<Self, String> {
        let kept = models.clone();
        let borrowed: &'static Models = unsafe { &*Arc::as_ptr(&kept) };
        let options = Options {
            beam: BEAM,
            ..Options::default()
        };
        Ok(Self {
            session: Session::new(borrowed, language, options)?,
            _models: kept,
        })
    }
}

fn corrupt(detail: impl Into<String>) -> DictationError {
    DictationError::new(ErrorCode::ModelCorrupt, detail)
}

fn not_started() -> DictationError {
    DictationError::new(ErrorCode::EngineCrashed, "not started")
}

fn unpack(dir: &Path, spec: &ModelSpec, key: &str) -> Result<Vec<u8>, DictationError> {
    let name = spec
        .engine_options
        .get(key)
        .ok_or_else(|| corrupt(format!("missing engine option {key}")))?;
    let file = File::open(dir.join(name)).map_err(|e| corrupt(format!("{name}: {e}")))?;
    let mut bytes = Vec::new();
    GzDecoder::new(file)
        .read_to_end(&mut bytes)
        .map_err(|e| corrupt(format!("{name}: {e}")))?;
    Ok(bytes)
}

fn join_words<'a>(words: impl IntoIterator<Item = &'a Word>) -> String {
    let mut text = String::new();
    for word in words {
        if !word.join && !text.is_empty() {
            text.push(' ');
        }
        text.push_str(&word.text);
    }
    text
}

fn map_events(
    lines: &mut Lines,
    events: Vec<Event>,
    latency_ms: u32,
    out: &mut Vec<DictationEvent>,
) {
    for event in events {
        match event {
            Event::Partial { open, tail } => {
                lines.partial(&join_words(open.iter().chain(&tail)), latency_ms, out)
            }
            Event::Commit(words) => lines.finish(&join_words(&words), latency_ms, out),
            Event::Replace(_) | Event::Eou { .. } => {}
        }
    }
}

impl TinyAsrEngine {
    fn recognize_pending(&mut self) -> Result<Vec<DictationEvent>, DictationError> {
        let live = self.session.as_mut().ok_or_else(not_started)?;
        let mut out = Vec::new();
        for chunk in std::mem::take(&mut self.pending).chunks(CHUNK_SAMPLES) {
            let started = Instant::now();
            let events = live.session.push(chunk);
            map_events(&mut self.lines, events, elapsed_ms(started), &mut out);
        }
        Ok(out)
    }
}

impl SpeechEngine for TinyAsrEngine {
    fn load(&mut self, dir: &Path, spec: &ModelSpec, language: &str) -> Result<(), DictationError> {
        self.session = None;
        self.models = None;
        let asr = unpack(dir, spec, "model")?;
        let vad = unpack(dir, spec, "vad")?;
        let mut models = Models::load(Files {
            asr: &asr,
            vad: &vad,
        })
        .map_err(corrupt)?;
        models.set_threads(THREADS);
        self.models = Some(Arc::new(models));
        self.language = language.to_string();
        Ok(())
    }

    fn start(&mut self) -> Result<(), DictationError> {
        let models = self
            .models
            .as_ref()
            .ok_or_else(|| DictationError::new(ErrorCode::EngineCrashed, "load first"))?;
        let session = LiveSession::new(models, &self.language)
            .map_err(|e| DictationError::new(ErrorCode::EngineCrashed, e))?;
        self.session = Some(session);
        self.pending.clear();
        self.lines.reset();
        Ok(())
    }

    fn accept(&mut self, pcm16k: &[f32]) -> Result<(), DictationError> {
        self.pending.extend_from_slice(pcm16k);
        Ok(())
    }

    fn poll(&mut self) -> Result<Vec<DictationEvent>, DictationError> {
        self.recognize_pending()
    }

    fn finish(&mut self) -> Result<Vec<DictationEvent>, DictationError> {
        let mut out = self.recognize_pending()?;
        let mut live = self.session.take().ok_or_else(not_started)?;
        let started = Instant::now();
        let events = live.session.finish();
        map_events(&mut self.lines, events, elapsed_ms(started), &mut out);
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{write::GzEncoder, Compression};
    use serde_json::Value;
    use std::io::Write;
    use std::path::PathBuf;

    fn catalog_spec() -> ModelSpec {
        let catalog: Vec<ModelSpec> = serde_json::from_str(include_str!(
            "../../../../src/features/dictation/catalog.json"
        ))
        .unwrap();
        catalog
            .into_iter()
            .find(|spec| spec.engine == "tinyasr")
            .unwrap()
    }

    fn words(value: &Value) -> Vec<Word> {
        value
            .as_array()
            .unwrap()
            .iter()
            .map(|word| Word {
                text: word["text"].as_str().unwrap().into(),
                start: 0.0,
                end: 0.0,
                join: word["join"].as_bool().unwrap_or(false),
            })
            .collect()
    }

    fn event(value: &Value) -> Event {
        match value["type"].as_str().unwrap() {
            "commit" => Event::Commit(words(&value["words"])),
            "replace" => Event::Replace(words(&value["words"])),
            "partial" => Event::Partial {
                open: words(&value["open"]),
                tail: words(&value["tail"]),
            },
            "eou" => Event::Eou { at: 0.0, p: 0.0 },
            other => panic!("unknown event {other}"),
        }
    }

    #[test]
    fn maps_the_events_shared_with_typescript_to_the_same_partials_and_finals() {
        let fixture: Value = serde_json::from_str(include_str!(
            "../../../../src/test/fixtures/dictation/tinyasr-events.json"
        ))
        .unwrap();
        let mut lines = Lines::default();
        for step in fixture["steps"].as_array().unwrap() {
            let events = step["events"]
                .as_array()
                .unwrap()
                .iter()
                .map(event)
                .collect();
            let mut out = Vec::new();
            map_events(&mut lines, events, 12, &mut out);
            let mut expected = step["expected"].clone();
            for event in expected.as_array_mut().unwrap() {
                if event["type"] == "final" {
                    event["latencyMs"] = 12.into();
                }
            }
            assert_eq!(serde_json::to_value(out).unwrap(), expected);
        }
    }

    fn gzip(bytes: &[u8]) -> Vec<u8> {
        let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
        encoder.write_all(bytes).unwrap();
        encoder.finish().unwrap()
    }

    fn model_dir(name: &str, asr: &[u8]) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("maibuk-tinyasr-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let options = catalog_spec().engine_options;
        std::fs::write(dir.join(&options["model"]), asr).unwrap();
        std::fs::write(dir.join(&options["vad"]), gzip(b"vad")).unwrap();
        dir
    }

    #[test]
    fn unpacks_a_gzipped_model_file() {
        let dir = model_dir("unpacks", &gzip(b"asr bytes"));
        assert_eq!(
            unpack(&dir, &catalog_spec(), "model").unwrap(),
            b"asr bytes"
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_damaged_model_file_is_model_corrupt() {
        let noise: Vec<u8> = (0..5_000u32).map(|i| (i * 31 % 251) as u8).collect();
        let whole = gzip(&noise);
        let mut changed = whole.clone();
        let checksum = changed.len() - 6;
        changed[checksum] ^= 1;
        let cases: [(&str, &[u8]); 4] = [
            ("plain", b"plain bytes"),
            ("cut", &whole[..whole.len() / 2]),
            ("changed", &changed),
            ("not-a-model", &whole),
        ];
        for (name, bytes) in cases {
            let dir = model_dir(name, bytes);
            let error = TinyAsrEngine::default()
                .load(&dir, &catalog_spec(), "en")
                .unwrap_err();
            assert_eq!(error.code, ErrorCode::ModelCorrupt, "{name}: {error:?}");
            std::fs::remove_dir_all(dir).unwrap();
        }
    }

    #[test]
    fn start_before_load_is_an_error_and_not_a_panic() {
        let mut engine = TinyAsrEngine::default();
        assert_eq!(engine.start().unwrap_err().code, ErrorCode::EngineCrashed);
        assert_eq!(engine.poll().unwrap_err().code, ErrorCode::EngineCrashed);
    }
}
