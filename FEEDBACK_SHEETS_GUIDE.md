# Panduan Setup Kotak Kritik & Saran (Google Sheets 2-Arah + Leaderboard)

Fitur **📮 Kotak Saran (Mini Retro Mailbox)** di Pegboard Desktop terhubung 2-arah ke **Google Sheets** milik tim (gratis, tanpa server sendiri).

## 1. Buat Google Sheet & Apps Script (2 Menit)
1. Buat Google Sheet baru (mis. **Pegboard Feedback Tim**).
2. Di menu atas, buka **Extensions → Apps Script**.
3. Hapus kode bawaan lalu tempel kode di bawah ini:

```javascript
const SHEET_NAME = "Feedback";

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(["Timestamp", "ID", "Nama", "Kategori", "Pesan", "Versi", "Tema", "Status", "Catatan Tim"]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents || "{}");
    const sh = getOrCreateSheet();
    const now = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm");
    sh.appendRow([
      now,
      data.id || Utilities.getUuid(),
      (data.author || "Anonim").trim(),
      data.category || "Saran Fitur",
      (data.message || "").trim(),
      data.appVersion || "0.1.0",
      data.theme || "retro",
      "Masuk",
      ""
    ]);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  const authorQuery = ((e && e.parameter && e.parameter.author) || "").trim().toLowerCase();
  const sh = getOrCreateSheet();
  const rows = sh.getDataRange().getValues();
  const myItems = [];
  const rankMap = {};

  for (let i = 1; i < rows.length; i++) {
    const [ts, id, nama, kategori, pesan, versi, tema, status, catatan] = rows[i];
    const author = String(nama || "Anonim").trim();
    const st = String(status || "Masuk").trim();
    const isReleased = /rilis|done|selesai/i.test(st);

    const key = author.toLowerCase();
    if (!rankMap[key]) {
      rankMap[key] = { author, count: 0, releasedCount: 0 };
    }
    rankMap[key].count += 1;
    if (isReleased) rankMap[key].releasedCount += 1;

    if (!authorQuery || key === authorQuery) {
      myItems.push({
        id: String(id || `row_${i}`),
        createdAt: String(ts || ""),
        author,
        category: String(kategori || "Saran"),
        message: String(pesan || ""),
        status: st,
        teamNote: String(catatan || "")
      });
    }
  }

  myItems.reverse();
  const leaderboard = Object.values(rankMap).sort((a, b) =>
    (b.releasedCount * 3 + b.count) - (a.releasedCount * 3 + a.count)
  );

  return ContentService
    .createTextOutput(JSON.stringify({ myItems: myItems.slice(0, 30), leaderboard: leaderboard.slice(0, 15) }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

4. Klik **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Klik **Deploy**, izinkan akses, lalu salin **Web App URL** (`https://script.google.com/macros/s/.../exec`).

---

## 2. Tanam URL Secara Rahasia (Tim Tidak Perlu Tahu Link-nya!)
1. Buat file `credential/feedback_endpoint.txt` di folder proyek ini (folder `credential/` sudah otomatis diabaikan oleh `.gitignore`, jadi **tidak akan ikut ter-push ke GitHub**).
2. Tempel **1 baris Web App URL** (`https://script.google.com/macros/s/.../exec`) ke dalam file `credential/feedback_endpoint.txt` lalu simpan.
3. Jalankan `npm run build` (atau `npm run tauri dev`). `src-tauri/build.rs` otomatis menyematkan URL tersebut ke dalam binary aplikasi.
4. Di aplikasi hasil build, kolom input URL **otomatis disembunyikan** — anggota tim cukup klik **📮 Kotak Saran** di atas rak kayu, isi **Nama**, pilih **Kategori**, tulis masukan, lalu klik **`📮 Kirim Masukan`**!

*(Di Google Sheets, kamu cukup mengubah kolom **`Status`** menjadi **`Diproses`** atau **`Rilis!`** dan menambahkan **`Catatan Tim`** — anggota tim akan otomatis menerima notifikasi perayaan 🎉 **Ide Kamu Terwujud!** di Pegboard mereka!)*
