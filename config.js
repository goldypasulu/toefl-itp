// Pengaturan sumber data bank soal.
// dataUrl bisa berupa:
//  - file di repo ini, misalnya "data/bank-soal.json" atau "data/bank-soal.csv"
//  - link Google Sheets yang dipublikasikan sebagai CSV
//    (File > Bagikan > Publikasikan ke web > pilih sheet > CSV), contoh:
//    "https://docs.google.com/spreadsheets/d/e/XXXX/pub?gid=0&single=true&output=csv"
//  - link JSON/CSV lain yang mengizinkan akses (CORS), misalnya raw.githubusercontent.com
// Bisa juga daftar beberapa sumber sekaligus: ["data/bank-soal.json", "https://...csv"]
//
// modulUrl: modul belajar (materi + soal per topik), terpisah dari paket tryout. Isi "" untuk mematikan.
//
// audioUrl: folder audio listening natural hasil tools/generate_audio.py (default "audio/").
// Kalimat yang belum punya rekaman otomatis memakai suara browser. Isi "" untuk mematikan.
window.TOEFL_CONFIG = {
  dataUrl: ["data/bank-soal.json", "data/paket-prediction-1.json"],
  modulUrl: "data/modul.json",
  audioUrl: "audio/"
};
