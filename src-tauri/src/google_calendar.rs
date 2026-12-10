use crate::google_auth;
use chrono::{NaiveDate, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEvent {
    pub id: String,
    pub summary: String,
    pub start: String,
    pub end: String,
    pub all_day: bool,
    pub meet_url: Option<String>,
    pub html_link: Option<String>,
    pub location: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GCalListResponse {
    #[serde(default)]
    items: Vec<GCalRawEvent>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GCalRawEvent {
    id: Option<String>,
    summary: Option<String>,
    status: Option<String>,
    start: Option<GCalDateTime>,
    end: Option<GCalDateTime>,
    hangout_link: Option<String>,
    conference_data: Option<GCalConferenceData>,
    html_link: Option<String>,
    location: Option<String>,
    description: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GCalDateTime {
    date: Option<String>,
    date_time: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GCalConferenceData {
    #[serde(default)]
    entry_points: Vec<GCalEntryPoint>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GCalEntryPoint {
    entry_point_type: Option<String>,
    uri: Option<String>,
}

fn extract_meet_url(raw: &GCalRawEvent) -> Option<String> {
    if let Some(ref link) = raw.hangout_link {
        if !link.trim().is_empty() {
            return Some(link.clone());
        }
    }
    if let Some(ref conf) = raw.conference_data {
        for ep in &conf.entry_points {
            if ep.entry_point_type.as_deref() == Some("video") {
                if let Some(ref uri) = ep.uri {
                    if !uri.trim().is_empty() {
                        return Some(uri.clone());
                    }
                }
            }
        }
    }
    // Fallback: cari link https://meet.google.com/... di location atau description
    for field in [&raw.location, &raw.description] {
        if let Some(text) = field {
            if let Some(idx) = text.find("https://meet.google.com/") {
                let slice = &text[idx..];
                let end = slice
                    .find(|c: char| c.is_whitespace() || c == '<' || c == '>' || c == '"' || c == ')')
                    .unwrap_or(slice.len());
                let candidate = &slice[..end];
                if candidate.len() > "https://meet.google.com/".len() {
                    return Some(candidate.to_string());
                }
            }
        }
    }
    None
}

pub async fn fetch_month_events(
    app: &AppHandle,
    year: i32,
    month: u32,
) -> Result<Vec<CalendarEvent>, String> {
    let token = google_auth::get_valid_access_token(app).await?;

    let first_day = NaiveDate::from_ymd_opt(year, month, 1)
        .ok_or_else(|| "Tanggal bulan tidak valid".to_string())?;
    let next_month_first = if month == 12 {
        NaiveDate::from_ymd_opt(year + 1, 1, 1)
    } else {
        NaiveDate::from_ymd_opt(year, month + 1, 1)
    }
    .ok_or_else(|| "Tanggal bulan berikutnya tidak valid".to_string())?;

    // Lebarkan sedikit (+/- 7 hari) agar tanggal tepi grid kalender ikut terisi
    let start_dt = Utc.from_utc_datetime(&(first_day - chrono::Duration::days(7)).and_hms_opt(0, 0, 0).unwrap());
    let end_dt = Utc.from_utc_datetime(&(next_month_first + chrono::Duration::days(7)).and_hms_opt(23, 59, 59).unwrap());

    let client = reqwest::Client::new();
    let res = client
        .get("https://www.googleapis.com/calendar/v3/calendars/primary/events")
        .bearer_auth(&token)
        .query(&[
            ("timeMin", start_dt.to_rfc3339()),
            ("timeMax", end_dt.to_rfc3339()),
            ("singleEvents", "true".to_string()),
            ("orderBy", "startTime".to_string()),
            ("maxResults", "250".to_string()),
        ])
        .send()
        .await
        .map_err(|e| format!("Gagal mengambil Google Calendar: {e}"))?;

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("Google Calendar API error ({status}): {body}"));
    }

    let parsed: GCalListResponse = res
        .json()
        .await
        .map_err(|e| format!("Gagal parsing event Google Calendar: {e}"))?;

    let mut events = Vec::new();
    for raw in parsed.items {
        if raw.status.as_deref() == Some("cancelled") {
            continue;
        }
        let Some(ref start_obj) = raw.start else {
            continue;
        };
        let (start_str, all_day) = if let Some(ref dt) = start_obj.date_time {
            (dt.clone(), false)
        } else if let Some(ref d) = start_obj.date {
            (d.clone(), true)
        } else {
            continue;
        };

        let end_str = raw
            .end
            .as_ref()
            .and_then(|e| e.date_time.clone().or_else(|| e.date.clone()))
            .unwrap_or_else(|| start_str.clone());

        let meet_url = extract_meet_url(&raw);
        events.push(CalendarEvent {
            id: raw.id.unwrap_or_default(),
            summary: raw
                .summary
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| "(Tanpa judul)".into()),
            start: start_str,
            end: end_str,
            all_day,
            meet_url,
            html_link: raw.html_link,
            location: raw.location,
        });
    }

    Ok(events)
}
