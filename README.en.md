# Xiaoe Replay Audio Capture

## Version Note v01

This version turns a field-tested “authorized Xiaoe replay -> local MP3” workflow into a reusable public repository. It includes generic scripts, placeholder examples, and usage notes only. It does not include course URLs, lesson titles, downloaded audio, login cookies, transcripts, or personal data.

[中文说明](README.zh-CN.md)

---

## What This Project Does

This project captures audio from Xiaoe course or live replay pages that you are authorized to watch, saves each replay as a local `.mp3`, and keeps a manifest so future runs can skip completed items.

It stops at local MP3 extraction. If you want transcripts, pass the output folder to a separate transcription pipeline.

---

## Core Workflow

1. Log in to Xiaoe in local Chrome and confirm the replay can play.
2. Start Chrome with a remote debugging port.
3. Capture the catalog API for a course part or section.
4. Build a local `_manifest.json`.
5. Open replay pages one by one and capture `.m3u8` or direct `.mp3` media URLs.
6. Convert media to mono 16 kHz MP3 with ffmpeg.
7. Validate generated MP3 files with ffmpeg.
8. Rerun the same job later to process only new or failed items.

---

## Use Cases

Use it for:

- Xiaoe courses, live classes, and replay lessons you can legally access
- Batch-saving course replays as local audio
- Course parts that keep receiving new lessons
- A clean audio layer before transcription, notes, or summaries

Not for:

- Courses or replays you are not authorized to access
- Bypassing platform permissions, payment controls, or DRM
- Publishing private course audio or transcripts
- Summarizing source content from titles only

---

## Project Layout

```text
xiaoe-replay-audio-capture/
  scripts/
    capture_catalog.js
    init_manifest.py
    capture_audio_batch.js
    extract_m3u8_audio.py
    extract_direct_audio.py
    validate_mp3_dir.py
  examples/
    env.example.ps1
  README.zh-CN.md
  README.en.md
```

Generated jobs look like:

```text
jobs/
  course-audio-YYYYMMDD-v01/
    api-part-a/
      catalog.json
      page-state.json
    PART-A-audio/
      01. lesson-title.mp3
      02. lesson-title.mp3
      _manifest.json
      _validation.json
    media-cache/
      <resource-id>/
```

`jobs/` is ignored by git.

---

## Requirements

- Node.js 18+
- Python 3.10+
- Chrome or Chromium
- A Xiaoe account that can play the target replay pages

Install dependencies:

```powershell
npm install
python -m pip install -r requirements.txt
npx playwright install chromium
```

---

## Quick Start

### 1. Start Chrome With Remote Debugging

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\launch_chrome_debug.ps1 `
  -UserDataDir ".\.chrome-xiaoe-auth" `
  -Port 9222
```

Log in to Xiaoe in that Chrome window and open the course page.

### 2. Configure Job Variables

```powershell
Copy-Item .\examples\env.example.ps1 .\env.local.ps1
notepad .\env.local.ps1
. .\env.local.ps1
```

### 3. Capture The Catalog

```powershell
npm run capture:catalog
```

### 4. Initialize The Manifest

```powershell
python .\scripts\init_manifest.py `
  --catalog "$env:CATALOG_JSON" `
  --audio-dir "$env:AUDIO_DIR" `
  --course "$env:COURSE_NAME" `
  --part "$env:PART_LABEL"
```

### 5. Capture MP3 Files

```powershell
npm run capture:audio
```

Rerun the same command after interruption. Completed files are skipped.

### 6. Validate MP3 Files

```powershell
python .\scripts\validate_mp3_dir.py --audio-dir "$env:AUDIO_DIR"
```

`bad: 0` means ffmpeg can decode every generated MP3.

---

## Manifest States

| State | Meaning |
|-------|---------|
| `pending` | Found in catalog but not processed |
| `capturing` | Opening page and capturing media |
| `extracting` | Converting captured media to MP3 |
| `done` | MP3 generated |
| `failed` | Current run failed; safe to retry |
| `source_unavailable` | Source page is no longer accessible |
| `no_audio_stream` | Captured media has no audio stream |

---

## Privacy And Compliance

- Use only for content you are authorized to access.
- Do not commit cookies, course links, media URLs, audio files, transcripts, or logs.
- `.gitignore` excludes generated jobs, media files, Chrome profiles, and common local artifacts.
- Before publishing, run `git status` and inspect staged changes.

---

## Transcription Afterward

This project stops at MP3. For transcripts, send the audio folder to your preferred ASR pipeline. Before writing summaries or reading notes, first verify that source audio, subtitles, or transcripts are available.

