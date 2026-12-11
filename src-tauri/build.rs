use std::env;
use std::fs;
use std::path::{Path, PathBuf};

fn embed_google_credentials() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap_or_default());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap_or_default());
    let out_file = out_dir.join("google_credentials.json");

    let mut candidate_dirs = Vec::new();
    if let Some(parent) = manifest_dir.parent() {
        candidate_dirs.push(parent.join("credential"));
    }
    candidate_dirs.push(manifest_dir.join("credential"));

    for dir in &candidate_dirs {
        println!("cargo:rerun-if-changed={}", dir.display());
    }

    let mut found_json: Option<PathBuf> = None;
    for dir in &candidate_dirs {
        if let Ok(entries) = fs::read_dir(dir) {
            let mut json_files: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.is_file() && p.extension().and_then(|e| e.to_str()) == Some("json"))
                .collect();
            json_files.sort();
            if let Some(first) = json_files.into_iter().next() {
                found_json = Some(first);
                break;
            }
        }
    }

    let content = match found_json {
        Some(path) => {
            println!("cargo:rerun-if-changed={}", path.display());
            fs::read_to_string(&path).unwrap_or_default()
        }
        None => String::new(),
    };

    write_if_changed(&out_file, &content);
}

fn embed_feedback_endpoint() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap_or_default());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap_or_default());
    let out_file = out_dir.join("feedback_endpoint.txt");

    println!("cargo:rerun-if-env-changed=PEGBOARD_FEEDBACK_ENDPOINT");

    let mut content = env::var("PEGBOARD_FEEDBACK_ENDPOINT")
        .unwrap_or_default()
        .trim()
        .to_string();

    if content.is_empty() {
        let mut candidates = Vec::new();
        if let Some(parent) = manifest_dir.parent() {
            candidates.push(parent.join("credential").join("feedback_endpoint.txt"));
            candidates.push(parent.join("credential").join("feedback_endpoint.txt.txt"));
        }
        candidates.push(manifest_dir.join("credential").join("feedback_endpoint.txt"));
        candidates.push(manifest_dir.join("credential").join("feedback_endpoint.txt.txt"));

        for path in &candidates {
            println!("cargo:rerun-if-changed={}", path.display());
            if path.is_file() {
                if let Ok(raw) = fs::read_to_string(path) {
                    let trimmed = raw.trim().to_string();
                    if !trimmed.is_empty() {
                        content = trimmed;
                        break;
                    }
                }
            }
        }
    }

    write_if_changed(&out_file, &content);
}

fn write_if_changed(path: &Path, content: &str) {
    if let Ok(existing) = fs::read_to_string(path) {
        if existing == content {
            return;
        }
    }
    let _ = fs::write(path, content);
}

fn main() {
    embed_google_credentials();
    embed_feedback_endpoint();
    tauri_build::build()
}
