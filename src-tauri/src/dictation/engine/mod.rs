use std::path::Path;

use crate::dictation::protocol::{DictationError, DictationEvent, ErrorCode, ModelSpec};

pub mod lines;
#[cfg(target_os = "linux")]
pub mod moonshine;
#[cfg(target_os = "linux")]
pub mod moonshine_ffi;
#[cfg(target_os = "linux")]
pub mod sherpa;
pub mod tinyasr;

pub trait SpeechEngine: Send {
    fn load(&mut self, dir: &Path, spec: &ModelSpec, language: &str) -> Result<(), DictationError>;
    fn start(&mut self) -> Result<(), DictationError>;
    fn accept(&mut self, pcm16k: &[f32]) -> Result<(), DictationError>;
    fn poll(&mut self) -> Result<Vec<DictationEvent>, DictationError>;
    fn finish(&mut self) -> Result<Vec<DictationEvent>, DictationError>;
    fn set_context(&mut self, _text: &str) {}
}

pub fn create_engine(spec: &ModelSpec) -> Result<Box<dyn SpeechEngine>, DictationError> {
    match spec.engine.as_str() {
        "tinyasr" => Ok(Box::new(tinyasr::TinyAsrEngine::default())),
        #[cfg(target_os = "linux")]
        "moonshine" => Ok(Box::new(moonshine::MoonshineEngine::new()?)),
        #[cfg(target_os = "linux")]
        "sherpa" => Ok(Box::new(sherpa::SherpaEngine::new())),
        other => Err(DictationError::new(
            ErrorCode::Unsupported,
            format!("engine {other}"),
        )),
    }
}
