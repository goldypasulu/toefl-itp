# Latihan TOEFL ITP

Aplikasi web statis untuk persiapan TOEFL ITP: latihan per section dengan pembahasan, full tryout berwaktu, listening dengan suara neural yang natural, dan prediksi skor. Tanpa server, tanpa VPS, tanpa biaya.

## Fitur

- **Belajar dulu sebelum tes**: 64 topik (29 modul Structure, 15 unit Listening, 20 bacaan Reading). Tiap topik berisi materi lalu latihan yang langsung dibahas, dengan progres dan skor per topik. Semua 64 topik sudah berisi materi dan soal.
- **Latih titik lemah**: pintasan di halaman Latihan untuk Listening Part B, Structure, dan Written Expression, memakai 100 soal paket `Fokus 1`. Paket yang namanya diawali `Fokus` hanya untuk latihan dan tidak muncul di Full tryout.
- **Latihan bebas per section**: Listening Part A/B/C, Structure, Written Expression, dan Reading dari paket tryout. Pembahasan bisa muncul langsung setelah menjawab atau di akhir latihan.
- **Full tryout**: 3 section berurutan (Listening ± 35 menit, Structure 25 menit, Reading 55 menit). Audio listening diputar sekali dengan mode lanjut otomatis seperti ujian asli.
- **Pembahasan** untuk setiap soal, lengkap dengan transkrip listening dan bacaan.
- **Prediksi skor** (310-677) dari rata-rata tiga hasil terakhir tiap section, memakai tabel konversi ITP yang umum dipakai buku persiapan. Ini perkiraan, bukan skor resmi.
- **Audio listening natural**: rekaman MP3 dari TTS neural (Kokoro open source, Microsoft Neural, atau Google Cloud) dibuat sekali lalu di-hosting gratis bersama situs. Tidak ada suara robot browser. Kecepatan bisa diatur.
- **Bank soal dinamis**: Google Sheets, file CSV/JSON, atau file di repo. Bank bawaan berisi 1 paket tryout lengkap (140 soal orisinal) dan paket latihan `Fokus 1` (100 soal).
- Riwayat bisa diklik untuk membuka jawaban dan pembahasan sesi itu. Riwayat dan pengaturan tersimpan di browser (localStorage), tidak dikirim ke mana pun.

## Hosting gratis (GitHub Pages + GitHub Actions)

1. Buat repository **publik** baru di GitHub, upload semua isi folder ini (termasuk folder `.github`, `audio`, dan `tools`).
2. Buka **Settings › Pages › Build and deployment**, pilih Source **GitHub Actions**.
3. Buka tab **Actions**. Workflow **Audio & deploy** berjalan otomatis setiap ada push: membuat audio untuk soal baru, menyimpannya ke repo, lalu men-deploy situs. Jalankan manual lewat **Run workflow** jika perlu.
4. Setelah beberapa menit aplikasi aktif di `https://<username>.github.io/<nama-repo>/`.

Semuanya gratis: GitHub Pages dan GitHub Actions tidak berbayar untuk repo publik. Satu paket soal menghasilkan audio sekitar 3 MB.

Alternatif tanpa Actions: Netlify (drag-and-drop folder ke app.netlify.com/drop) atau Cloudflare Pages. Buat audionya dulu di komputer sendiri (lihat di bawah), lalu upload folder lengkap.

> Jangan buka `index.html` langsung dengan klik dua kali (`file://`), karena browser memblokir pemuatan file data. Untuk mencoba di komputer: `python3 -m http.server` di folder ini, lalu buka `http://localhost:8000`.

## Audio listening natural

Aplikasi hanya memutar rekaman MP3 yang dibuat sebelumnya dengan TTS neural (suara text-to-speech bawaan browser tidak dipakai karena terdengar robotik):

- Setiap baris naskah (`M:`, `W:`, `N:`) dan setiap pertanyaan menjadi satu klip di folder `audio/`. Nama file adalah hash dari peran + teks, jadi hanya kalimat baru atau yang diubah yang dibuat ulang.
- Soal yang audionya belum dibuat (misalnya soal baru dari Google Sheets yang belum diproses) menampilkan transkrip sampai audionya dibuat.
- Menu **Suara** di aplikasi menunjukkan berapa kalimat yang sudah direkam.
- Alur seperti ujian asli: Part B dan C memutar percakapan/talk sekali tanpa soal tampil, lalu tiap pertanyaan dibacakan dan pilihan jawaban muncul. Pertanyaan listening tidak ditulis, dan audio tidak bisa diulang (kecuali Part A di mode latihan).

### Membuat audio di komputer sendiri

Butuh Python 3.10+ dan ffmpeg (macOS: `brew install ffmpeg`; Windows: `winget install ffmpeg`).

```bash
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r tools/requirements.txt
python tools/generate_audio.py     # membaca sumber soal dari config.js
```

Model Kokoro (±110 MB) diunduh otomatis sekali ke `~/.cache/toefl-itp-tts`. Satu paket (±120 klip) selesai sekitar 2 menit di laptop biasa; run berikutnya hanya memproses kalimat baru.

### Memilih suara

Atur di `tools/audio-config.json`, format `mesin:suara` untuk pria (`M`), wanita (`W`), dan narator (`N`):

| Mesin | Contoh suara pria US | Contoh suara wanita US | Catatan |
|---|---|---|---|
| `kokoro` | `am_michael`, `am_fenrir`, `am_puck`, `am_echo`, `am_eric`, `am_liam`, `am_onyx` | `af_heart`, `af_bella`, `af_nicole`, `af_sarah` | Open source (Apache-2.0), offline, tanpa akun. Default. |
| `edge` | `en-US-AndrewNeural`, `en-US-BrianNeural`, `en-US-ChristopherNeural`, `en-US-GuyNeural`, `en-US-EricNeural` | `en-US-AvaNeural`, `en-US-JennyNeural`, `en-US-AriaNeural`, `en-US-EmmaNeural` | Suara Microsoft Neural lewat `edge-tts`. Gratis tanpa API key, butuh internet. Bukan layanan resmi, bisa berubah sewaktu-waktu. |
| `google` | `en-US-Chirp3-HD-Charon`, `en-US-Chirp3-HD-Puck`, `en-US-Neural2-D`, `en-US-Neural2-J` | `en-US-Chirp3-HD-Aoede`, `en-US-Neural2-F` | Google Cloud Text-to-Speech. Butuh API key (env `GOOGLE_TTS_API_KEY`) dan akun billing, tapi ada kuota gratis bulanan yang jauh di atas kebutuhan (1 paket ±14 ribu karakter). |

Mesin boleh dicampur, misalnya pria `edge:en-US-AndrewNeural`, wanita `kokoro:af_heart`.

Dengarkan dulu sebelum memilih. Perintah ini membuat contoh percakapan di `tools/samples/`:

```bash
python tools/generate_audio.py --try kokoro:am_michael kokoro:am_puck edge:en-US-AndrewNeural edge:en-US-GuyNeural
```

Setelah mengganti suara, jalankan `python tools/generate_audio.py` lagi (atau push ke GitHub). Klip dengan suara lama otomatis dibuat ulang.

Untuk Google Cloud lewat GitHub Actions: simpan API key di **Settings › Secrets and variables › Actions** dengan nama `GOOGLE_TTS_API_KEY`.

## Mengganti soal

### Cara 1: Google Sheets (paling mudah, bisa diedit siapa saja)

1. Di aplikasi, buka **Bank soal › Unduh CSV** (atau pakai `data/template-bank-soal.csv`).
2. Di Google Sheets: **File › Impor › Upload** file CSV tersebut.
3. Edit atau tambah soal. Untuk paket baru, isi kolom `paket` dengan nama lain, misalnya `Paket 2`.
4. **File › Bagikan › Publikasikan ke web**, pilih sheet, format **Nilai yang dipisahkan koma (.csv)**, lalu **Publikasikan**. Salin link-nya.
5. Pilih salah satu:
   - Untuk semua pengguna: tempel link di `config.js` → `dataUrl: "https://docs.google.com/.../pub?output=csv"`. Setiap perubahan di Sheets otomatis terbaca (Google bisa butuh beberapa menit untuk memperbarui). Untuk audio natural soal baru, jalankan workflow **Audio & deploy** secara manual di tab Actions, atau aktifkan jadwal harian di `.github/workflows/audio.yml`.
   - Hanya untuk browser sendiri: tempel di **Bank soal › Muat dari link**.

### Cara 2: File JSON/CSV di repo

Edit `data/bank-soal.json` (atau ganti dengan CSV dan ubah `dataUrl`), commit, selesai. `dataUrl` juga bisa berupa daftar beberapa file:

```js
window.TOEFL_CONFIG = { dataUrl: ["data/bank-soal.json", "data/paket-2.csv"] };
```

### Cara 3: Impor file di aplikasi

**Bank soal › Impor file**: pilih .csv atau .json. Pilih "Ganti semua soal" atau "Tambahkan ke bank sekarang". Tersimpan di browser itu saja.

## Modul belajar (`data/modul.json`)

Modul terpisah dari paket tryout, supaya soal tryout tetap belum pernah dilihat. Isi file:

- `sections`: judul section dan nama kelompok Structure (A–D).
- `modules`: daftar topik. Tiap topik punya `id` (misalnya `S-06`, `L-04`, `R-01`), `sec`, `no`, `group` (khusus Structure), `title`, `sub` (subjudul, misalnya judul bahasa Inggris), `desc` (baris singkat di daftar), `goal` (tujuan belajar), `n` (jumlah soal yang direncanakan), lalu isi materinya:
  - `lessons`: kartu materi bernomor. Tiap kartu berisi `title`, `body`, dan opsional `sentence`, `examples` (daftar baris contoh), serta `tips`.
  - `sentence`: contoh kalimat beranotasi. Beri awalan pada kata: `S:` subject, `V:` verb, `C:` connector, `X:` bukan S/V. Contoh: `The S:farmer V:sells fresh vegetables X:every X:Saturday.`
  - `strategies` (untuk Reading): kartu "Ketika soalnya bertanya…" berisi `ask` (pola pertanyaan) dan `tip`.
  - `vocab`: kosakata penting, berupa daftar pasangan `["kata", "arti"]`.
  - Teks `body`, `tip`, dan `tips` mendukung Markdown sederhana: `**tebal**`, `*miring*`, `` `kode` ``, daftar `- `, dan tabel `| a | b |`.
- `items`: soal dengan kolom yang sama seperti bank soal, ditambah kolom `modul` berisi id topiknya.

Topik tanpa soal tampil dengan status "Segera". Audio listening untuk modul ikut dibuat oleh `tools/generate_audio.py` dan GitHub Actions. Progres disimpan di browser (localStorage). Hasil latihan modul tidak dihitung ke prediksi skor, karena soalnya fokus satu topik.

## Format kolom

| Kolom | Isi |
|---|---|
| `type` | `question` untuk soal; `group` untuk percakapan panjang (Part B), talk (Part C), atau bacaan (Reading) |
| `id` | ID unik, misalnya `P2-LA-01` |
| `paket` | Nama paket tryout, misalnya `Paket 2` |
| `part` | `LA`, `LB`, `LC` (Listening Part A/B/C), `S` (Structure), `W` (Written Expression), `R` (Reading) |
| `group` | Untuk soal Part B/C/Reading: ID baris `group` induknya |
| `title` | Judul percakapan/bacaan (baris group) |
| `content` | Naskah audio atau teks bacaan. Naskah per baris dengan awalan `M:` pria, `W:` wanita, `N:` narator. Paragraf bacaan dipisah baris kosong; jika bacaan ditulis per baris (satu enter per baris), nomor baris muncul otomatis. Untuk Part A, naskah ada di baris soal |
| `question` | Pertanyaan. Structure: rumpang ditulis `____`. Written Expression: tandai 4 bagian bergaris dengan `{A|teks}` … `{D|teks}`, kolom a-d boleh kosong |
| `a` `b` `c` `d` | Pilihan jawaban |
| `answer` | Kunci: A, B, C, atau D |
| `explanation` | Pembahasan: mengapa kunci jawaban benar. Mendukung Markdown sederhana (`**tebal**`, `*miring*`, daftar `- `, kutipan `> `) |
| `fix` | Opsional. Perbaikan bagian yang salah (Written Expression), misalnya `student` |
| `why_a` … `why_d` | Opsional. Mengapa pilihan itu salah. Pengguna melihat alasan untuk pilihan yang ia jawab, pilihan lain bisa dibuka. Kolom kunci jawaban dikosongkan |
| `concept` | Opsional. Konsep yang diuji, misalnya `Determiner + noun tunggal` |

Satu tryout penuh butuh 30 (LA) + 8 (LB) + 12 (LC) + 15 (S) + 25 (W) + 50 (R) = 140 soal. Paket yang belum lengkap tetap bisa dipakai; waktu dan skornya diskalakan.

## Catatan

- Soal bawaan adalah soal latihan orisinal bergaya TOEFL ITP, bukan soal resmi ETS.
- Struktur file: `index.html`, `config.js` (sumber data), `css/style.css`, `js/app.js`, `data/` (bank soal), `audio/` (klip MP3 + `manifest.json`), `tools/` (generator audio), `.github/workflows/audio.yml` (otomatisasi).
