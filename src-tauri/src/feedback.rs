use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackSubmitPayload {
    pub endpoint: String,
    pub id: String,
    pub author: String,
    pub category: String,
    pub message: String,
    pub theme: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackEntry {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub team_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContributorRank {
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub count: u32,
    #[serde(default)]
    pub released_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FeedbackBoardResponse {
    #[serde(default)]
    pub my_items: Vec<FeedbackEntry>,
    #[serde(default)]
    pub leaderboard: Vec<ContributorRank>,
}

const EMBEDDED_FEEDBACK_ENDPOINT: &str =
    include_str!(concat!(env!("OUT_DIR"), "/feedback_endpoint.txt"));

pub fn has_embedded_endpoint() -> bool {
    !EMBEDDED_FEEDBACK_ENDPOINT.trim().is_empty()
}

fn validate_endpoint(raw: &str) -> Result<String, String> {
    let embedded = EMBEDDED_FEEDBACK_ENDPOINT.trim();
    let url = if !embedded.is_empty() {
        embedded
    } else {
        raw.trim()
    };
    if url.is_empty() {
        return Err("URL Google Apps Script belum diatur".into());
    }
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("URL harus diawali https://".into());
    }
    Ok(url.to_string())
}

pub async fn submit_feedback(
    payload: FeedbackSubmitPayload,
    app_version: String,
) -> Result<String, String> {
    let endpoint = validate_endpoint(&payload.endpoint)?;
    if payload.message.trim().is_empty() {
        return Err("Pesan masukan tidak boleh kosong".into());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("Gagal membuat HTTP client: {e}"))?;

    let body = serde_json::json!({
        "action": "submit",
        "id": payload.id,
        "author": if payload.author.trim().is_empty() { "Anonim" } else { payload.author.trim() },
        "category": payload.category,
        "message": payload.message.trim(),
        "appVersion": app_version,
        "theme": payload.theme,
    });

    let resp = client
        .post(&endpoint)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Gagal mengirim ke Google Sheets: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Server mengembalikan status {}", resp.status()));
    }
    Ok("Terkirim".into())
}

pub async fn fetch_feedback_board(
    endpoint: String,
    author: String,
) -> Result<FeedbackBoardResponse, String> {
    let base = validate_endpoint(&endpoint)?;
    let mut parsed =
        url::Url::parse(&base).map_err(|e| format!("Format URL endpoint tidak valid: {e}"))?;
    parsed
        .query_pairs_mut()
        .append_pair("action", "board")
        .append_pair("author", author.trim());

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| format!("Gagal membuat HTTP client: {e}"))?;

    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| format!("Gagal memuat data dari Google Sheets: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Server mengembalikan status {}", resp.status()));
    }

    let text = resp
        .text()
        .await
        .map_err(|e| format!("Gagal membaca respons server: {e}"))?;

    serde_json::from_str::<FeedbackBoardResponse>(&text)
        .map_err(|e| format!("Format JSON dari Apps Script tidak sesuai ({e})"))
}
