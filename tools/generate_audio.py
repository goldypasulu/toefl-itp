#!/usr/bin/env python3
"""Buat audio listening (MP3) yang natural dari bank soal.

Audio dibuat sekali, disimpan di folder audio/, lalu diputar aplikasi. Tidak perlu server:
cukup commit folder audio/ ke GitHub Pages (atau biarkan GitHub Actions yang membuatnya).

Setiap baris naskah (M:/W:/N:) dan setiap pertanyaan menjadi satu klip. Nama file adalah hash
dari peran + teks, jadi:
  - hanya klip baru/berubah yang dibuat ulang (cepat saat menambah soal),
  - soal dari Google Sheets tetap mendapat audio natural selama teksnya sudah pernah dibuat,
  - teks yang belum punya klip otomatis memakai suara browser.

Contoh:
  python tools/generate_audio.py                      # pakai sumber di config.js
  python tools/generate_audio.py --source data/paket-2.csv
  python tools/generate_audio.py --try kokoro:am_michael edge:en-US-AndrewNeural
  python tools/generate_audio.py --force              # buat ulang semua klip

Mesin suara (atur di tools/audio-config.json, format "mesin:suara"):
  kokoro:<voice>  open source (Apache-2.0), jalan offline di CPU. Model ±90 MB diunduh otomatis.
  edge:<voice>    suara Microsoft Neural lewat edge-tts. Gratis, tanpa API key, perlu internet.
  google:<voice>  Google Cloud Text-to-Speech. Perlu env GOOGLE_TTS_API_KEY (ada kuota gratis bulanan).
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_JS = ROOT / "config.js"
AUDIO_CFG = Path(__file__).resolve().parent / "audio-config.json"
OUT = ROOT / "audio"
CACHE = Path(os.environ.get("TOEFL_TTS_CACHE", Path.home() / ".cache" / "toefl-itp-tts"))
KOKORO_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
KOKORO_FILES = ("kokoro-v1.0.int8.onnx", "voices-v1.0.bin")

LISTEN_PARTS = ("LA", "LB", "LC")
PART_ALIAS = {"LISTENINGA": "LA", "PARTA": "LA", "LISTENINGB": "LB", "PARTB": "LB", "LISTENINGC": "LC",
              "PARTC": "LC", "STRUCTURE": "S", "WRITTEN": "W", "WRITTENEXPRESSION": "W", "WE": "W",
              "READING": "R", "READINGCOMPREHENSION": "R"}
VALID_PARTS = {"LA", "LB", "LC", "S", "W", "R"}

# Kalimat tetap yang juga diputar aplikasi (harus sama persis dengan js/app.js).
FIXED = [
    ("N", "Listen to a conversation."),
    ("N", "Listen to a talk."),
    ("W", "Hi, this is the woman's voice for the listening section."),
    ("M", "Hello, this is the man's voice for the listening section."),
    ("N", "What does the man mean?"),
]
SAMPLE = [("M", "Hi Lisa. You look excited. What's going on?"),
          ("W", "I just found out I got the summer internship at the natural history museum."),
          ("N", "What does the woman say about the internship?")]


# ---------- hash (sama dengan clipKey() di js/app.js) ----------
def norm(text: str) -> str:
    return re.sub(r"\s+", " ", str(text)).strip()


def clip_key(role: str, text: str) -> str:
    h = 0xCBF29CE484222325
    for b in f"{role}|{norm(text)}".encode("utf-8"):
        h ^= b
        h = (h * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    return f"{h:016x}"


# ---------- membaca bank soal ----------
ROLE_RE = re.compile(r"^\s*(M|W|N|MAN|WOMAN|NARRATOR|PRIA|WANITA)\s*[:：]\s*(.*)$", re.I)


def parse_script(text: str):
    out, role = [], "N"
    for line in re.split(r"\r?\n", str(text or "")):
        m = ROLE_RE.match(line)
        if m:
            k = m.group(1).upper()
            role = "M" if k in ("M", "MAN", "PRIA") else "W" if k in ("W", "WOMAN", "WANITA") else "N"
            if m.group(2).strip():
                out.append((role, m.group(2).strip()))
        elif line.strip():
            out.append((role, line.strip()))
    return out


def sources_from_config() -> list[str]:
    if not CONFIG_JS.exists():
        return ["data/bank-soal.json"]
    js = "\n".join(l for l in CONFIG_JS.read_text("utf-8").splitlines() if not l.strip().startswith("//"))
    out = []
    for key, default in (("dataUrl", ["data/bank-soal.json"]), ("modulUrl", ["data/modul.json"])):
        m = re.search(key + r"\s*:\s*(\[[^\]]*\]|\"[^\"]*\"|'[^']*')", js)
        out += re.findall(r"[\"']([^\"']+)[\"']", m.group(1)) if m else default
    return out


def read_source(src: str) -> str:
    if re.match(r"^https?://", src):
        req = urllib.request.Request(src, headers={"User-Agent": "toefl-itp-audio"})
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read().decode("utf-8")
    return (ROOT / src).read_text("utf-8")


def parse_data(text: str) -> list[dict]:
    t = text.lstrip("\ufeff").strip()
    if t.startswith("{") or t.startswith("["):
        j = json.loads(t)
        return j if isinstance(j, list) else j.get("items", [])
    first = t.split("\n", 1)[0]
    delim = ";" if first.count(";") > first.count(",") else ","
    rows = list(csv.reader(io.StringIO(t), delimiter=delim))
    head = [h.strip().lower() for h in rows[0]] if rows else []
    return [dict(zip(head, r + [""] * (len(head) - len(r)))) for r in rows[1:] if any(c.strip() for c in r)]


def load_bank(srcs: list[str]):
    rows = []
    for s in srcs:
        try:
            rows += parse_data(read_source(s))
            print(f"  sumber: {s}")
        except Exception as e:  # noqa: BLE001
            print(f"  ! gagal memuat {s}: {e}", file=sys.stderr)
    groups, qs = {}, []
    for r0 in rows:
        r = {str(k).strip().lower(): (v.strip() if isinstance(v, str) else v) for k, v in r0.items()}
        if isinstance(r.get("options"), list):
            r["a"], r["b"], r["c"], r["d"] = (r["options"] + ["", "", "", ""])[:4]
        raw = re.sub(r"[^A-Z]", "", str(r.get("part") or "").upper())
        part = raw if raw in VALID_PARTS else PART_ALIAS.get(raw)
        if not part:
            continue
        typ = str(r.get("type") or ("question" if r.get("question") else "group")).lower()
        rid = str(r.get("id") or "").strip()
        paket = str(r.get("paket") or "Umum").strip() or "Umum"
        if typ == "group":
            groups[rid] = {"id": rid, "part": part, "paket": paket, "content": str(r.get("content") or "")}
            continue
        ans = str(r.get("answer") or "").strip().upper()[:1]
        opts = [str(r.get(k) or "") for k in "abcd"]
        if part == "W" and not any(opts):
            opts = ["x"] * 4
        if not ans or ans not in "ABCD" or len([o for o in opts if o]) < 2:
            continue
        qs.append({"id": rid, "part": part, "paket": paket, "modul": str(r.get("modul") or ""), "group": str(r.get("group") or ""),
                   "content": str(r.get("content") or ""), "question": str(r.get("question") or "")})
    for q in qs:
        if q["group"] and q["group"] not in groups:
            q["group"] = ""
    return groups, qs


def collect_lines(groups, qs) -> dict[str, tuple[str, str]]:
    """Semua (peran, teks) yang mungkin diputar aplikasi."""
    lines: dict[str, tuple[str, str]] = {}

    def add(role, text):
        if norm(text):
            lines[clip_key(role, text)] = (role, norm(text))

    for role, text in FIXED:
        add(role, text)
    used_groups = set()
    for q in qs:
        if q["part"] not in LISTEN_PARTS:
            continue
        if q["part"] == "LA" or not q["group"]:
            for role, text in parse_script(q["content"]):
                add(role, text)
        else:
            used_groups.add(q["group"])
        add("N", q["question"])
    for gid in used_groups:
        for role, text in parse_script(groups[gid]["content"]):
            add(role, text)
    # "Questions X through Y. Listen to ..." sesuai urutan tryout tiap paket (lihat startTryoutSection di app.js)
    for paket in dict.fromkeys(q["paket"] for q in qs if not q["modul"]):
        items = [q for p in LISTEN_PARTS for q in qs if q["part"] == p and q["paket"] == paket and not q["modul"]]
        seen = set()
        for q in items:
            if q["part"] == "LA" or not q["group"] or q["group"] in seen:
                continue
            seen.add(q["group"])
            idx = [i for i, x in enumerate(items) if x["group"] == q["group"]]
            kind = "a conversation" if q["part"] == "LB" else "a talk"
            add("N", f"Questions {idx[0] + 1} through {idx[-1] + 1}. Listen to {kind}.")
    return lines


# ---------- mesin suara ----------
class Engines:
    def __init__(self, speed: float):
        self.speed = speed
        self._kokoro = None

    def synth(self, spec: str, text: str) -> tuple[bytes, str]:
        """Kembalikan (data audio, format ffmpeg)."""
        engine, _, voice = spec.partition(":")
        engine = engine.lower()
        if engine == "kokoro":
            return self._kokoro_synth(voice, text)
        if engine == "edge":
            return self._edge_synth(voice, text), "mp3"
        if engine == "google":
            return self._google_synth(voice, text), "mp3"
        raise SystemExit(f"Mesin suara tidak dikenal: {spec} (pakai kokoro:, edge:, atau google:)")

    def _kokoro_synth(self, voice, text):
        if self._kokoro is None:
            try:
                from kokoro_onnx import Kokoro
            except ImportError:
                raise SystemExit("Pasang dulu: pip install -r tools/requirements.txt")
            CACHE.mkdir(parents=True, exist_ok=True)
            for f in KOKORO_FILES:
                p = CACHE / f
                if not p.exists():
                    print(f"  mengunduh model Kokoro {f} ...")
                    tmp = p.with_suffix(".part")
                    urllib.request.urlretrieve(KOKORO_URL + f, tmp)
                    tmp.rename(p)
            self._kokoro = Kokoro(str(CACHE / KOKORO_FILES[0]), str(CACHE / KOKORO_FILES[1]))
        lang = "en-gb" if voice[:1] == "b" else "en-us"
        samples, sr = self._kokoro.create(text, voice=voice, speed=self.speed, lang=lang)
        import numpy as np
        return np.asarray(samples, dtype="<f4").tobytes(), f"f32le:{sr}"

    def _edge_synth(self, voice, text):
        try:
            import edge_tts
        except ImportError:
            raise SystemExit("Pasang dulu: pip install -r tools/requirements.txt")
        rate = f"{round((self.speed - 1) * 100):+d}%"

        async def run():
            buf = bytearray()
            async for chunk in edge_tts.Communicate(text, voice, rate=rate).stream():
                if chunk["type"] == "audio":
                    buf.extend(chunk["data"])
            return bytes(buf)

        return asyncio.run(run())

    def _google_synth(self, voice, text):
        key = os.environ.get("GOOGLE_TTS_API_KEY")
        if not key:
            raise SystemExit("Set env GOOGLE_TTS_API_KEY untuk memakai suara google:")
        lang = "-".join(voice.split("-")[:2])
        body = {"input": {"text": text}, "voice": {"languageCode": lang, "name": voice},
                "audioConfig": {"audioEncoding": "MP3"}}
        if "Chirp" not in voice:  # Chirp 3 HD tidak menerima speakingRate di semua region
            body["audioConfig"]["speakingRate"] = self.speed
        req = urllib.request.Request(f"https://texttospeech.googleapis.com/v1/text:synthesize?key={key}",
                                     data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=60) as r:
            import base64
            return base64.b64decode(json.load(r)["audioContent"])


def encode_mp3(data: bytes, fmt: str, dest: Path, bitrate: str):
    if fmt.startswith("f32le"):
        inp = ["-f", "f32le", "-ar", fmt.split(":")[1], "-ac", "1", "-i", "pipe:0"]
    else:
        inp = ["-f", fmt, "-i", "pipe:0"]
    tmp = dest.with_suffix(".tmp.mp3")
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *inp,
           "-af", "loudnorm=I=-18:TP=-2:LRA=11", "-ar", "24000", "-ac", "1", "-b:a", bitrate, str(tmp)]
    subprocess.run(cmd, input=data, check=True)
    tmp.replace(dest)


def synth_with_retry(eng: Engines, spec: str, text: str, tries=3):
    for i in range(tries):
        try:
            return eng.synth(spec, text)
        except SystemExit:
            raise
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print(f"  ulangi ({e})")
            time.sleep(2 * (i + 1))


# ---------- main ----------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", nargs="*", help="file/URL bank soal (default: dataUrl di config.js)")
    ap.add_argument("--force", action="store_true", help="buat ulang semua klip")
    ap.add_argument("--no-prune", action="store_true", help="jangan hapus klip yang tidak dipakai lagi")
    ap.add_argument("--try", dest="try_voices", nargs="+", metavar="MESIN:SUARA",
                    help="buat contoh percakapan dengan suara ini ke tools/samples/ untuk dibandingkan")
    args = ap.parse_args()

    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg belum terpasang (macOS: brew install ffmpeg, Ubuntu: sudo apt install ffmpeg)")
    cfg = json.loads(AUDIO_CFG.read_text("utf-8"))
    voices, speed, bitrate = cfg["voices"], float(cfg.get("speed", 1.0)), cfg.get("bitrate", "48k")
    eng = Engines(speed)

    if args.try_voices:
        d = Path(__file__).resolve().parent / "samples"
        d.mkdir(exist_ok=True)
        for spec in args.try_voices:
            dest = d / (re.sub(r"[^\w.-]+", "_", spec) + ".mp3")
            text = " ".join(t for _, t in SAMPLE)
            data, fmt = synth_with_retry(eng, spec, text)
            encode_mp3(data, fmt, dest, bitrate)
            print(f"  {dest.relative_to(ROOT)}")
        return

    srcs = args.source or sources_from_config()
    print("Memuat bank soal...")
    groups, qs = load_bank(srcs)
    lines = collect_lines(groups, qs)

    OUT.mkdir(exist_ok=True)
    man_path = OUT / "manifest.json"
    old = json.loads(man_path.read_text("utf-8")) if man_path.exists() else {}
    old_clips = old.get("clips", {})
    clips, todo = {}, []
    for key, (role, text) in lines.items():
        spec = voices[role]
        prev = old_clips.get(key)
        if not args.force and prev and prev.get("v") == spec and (OUT / f"{key}.mp3").exists():
            clips[key] = prev
        else:
            todo.append((key, role, text, spec))
    print(f"{len(lines)} klip dipakai, {len(lines) - len(todo)} sudah ada, {len(todo)} perlu dibuat.")

    t0 = time.time()
    for n, (key, role, text, spec) in enumerate(todo, 1):
        data, fmt = synth_with_retry(eng, spec, text)
        encode_mp3(data, fmt, OUT / f"{key}.mp3", bitrate)
        clips[key] = {"r": role, "v": spec}
        print(f"  [{n}/{len(todo)}] {role} {spec}: {text[:60]}{'...' if len(text) > 60 else ''}")
        if n % 25 == 0:  # simpan progres berkala
            man_path.write_text(json.dumps({**old, "clips": {**old_clips, **clips}}, indent=0), "utf-8")

    if args.no_prune:
        clips = {**old_clips, **clips}
    else:
        removed = 0
        for f in OUT.glob("*.mp3"):
            if f.stem not in clips:
                f.unlink()
                removed += 1
        if removed:
            print(f"{removed} klip lama dihapus.")
    manifest = {"version": 1, "voices": voices, "speed": speed, "count": len(clips),
                "clips": dict(sorted(clips.items()))}
    man_path.write_text(json.dumps(manifest, indent=0), "utf-8")
    size = sum(f.stat().st_size for f in OUT.glob("*.mp3")) / 1e6
    print(f"Selesai dalam {time.time() - t0:.0f} detik. {len(clips)} klip, {size:.1f} MB di audio/.")


if __name__ == "__main__":
    main()
