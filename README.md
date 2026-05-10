# Duolingo → Anki

**Export your Duolingo vocabulary to beautifully formatted Anki flashcards** with audio, readings, and contextual tags — all automatically synchronized with your course progress.

![Node.js](https://img.shields.io/badge/Node.js-26-green) ![Docker](https://img.shields.io/badge/Docker-Supported-blue) ![License](https://img.shields.io/badge/License-MIT-gray)

## 🎯 Features

✨ **Smart Card Generation**
- Word on front, reading + translation + detailed meaning + audio on back
- Audio sourced directly from Duolingo's cloud CDN
- Organized by section and unit for structured learning

📊 **Progress Tracking**
- Automatically detects your current section/unit
- Tags cards by section and unit for easy filtering
- File naming reflects your progress: `duolingo_s3_u7.apkg`

🔤 **Japanese-Specific Enrichment** (configurable for other languages)
- Readings in Hiragana/Katakana via [KanjiAPI](https://kanjiapi.dev)
- Detailed meanings from multiple sources
- Supports any Duolingo language pair (configure via `.env`)

🚀 **Production-Ready**
- No external dependencies (uses Node.js built-in modules: `sqlite`, `zlib`)
- Containerized with Docker for consistent environments
- Resilient HTTP with exponential backoff + jitter (prevents rate-limit hammering)
- Modular ESM architecture (9 focused modules, <200 lines each)

## 📦 What You Get

The `.apkg` file contains:
- **Cards** for your current vocabulary size
- **Audio files** from Duolingo's CDN
- **Anki model** with 5 fields: Word, Reading, Translation, DetailedMeaning, Audio
- **Section/Unit tags** for filtering (e.g., "Section_3::Unit_7")
- **Ready to import** into Anki via `File → Import`

## 🚀 Quick Start

### Option 1: Docker (Recommended — No setup needed)

```bash
# 1. Clone & configure
git clone <this-repo>
cd duo-to-anki
cp .env.example .env

# 2. Add your Duolingo JWT token to .env
#    (see "Get Your JWT Token" below)

# 3. Generate & import
docker compose run --rm duo-to-anki

# Output: ./output/duolingo_s3_u7.apkg (or your progress)
open output/*.apkg  # or import manually into Anki
```

### Option 2: Local Node (Requires Node 24+)

```bash
# 1. Setup
git clone <this-repo>
cd duo-to-anki
cp .env.example .env
# Edit .env: add DUOLINGO_JWT, customize languages if needed

# 2. Run
OUTPUT_DIR=./output node index.js

# Output: ./output/duolingo_s3_u7.apkg
```

## 🔑 Get Your Duolingo JWT Token

1. **Open Duolingo** in your browser: https://duolingo.com
2. **Open DevTools**: Right-click → "Inspect" (or `Cmd+Option+I`)
3. **Go to Application tab** → Cookies → https://duolingo.com
4. **Find `jwt_token`** cookie, copy its value
5. **Paste into `.env`** as `DUOLINGO_JWT=<your-token>`

## ⚙️ Configuration

Edit `.env` (or `.env.example` as a template):

```bash
# Your JWT token from Duolingo (required)
DUOLINGO_JWT=eyJhbGciOiJIUzI1NiI...

# Learning language (ja, en, es, de, fr, etc.)
LEARNING_LANGUAGE=ja

# UI language for API responses (usually en)
UI_LANGUAGE=en

# Name for your Anki deck
DECK_NAME=Duolingo Japanese

# Output directory (inside container: /output, mapped to ./output locally)
OUTPUT_DIR=/output
```

## 📊 How It Works

Modular ESM structure (Node 26 native):

```
src/
├── config.js          # Environment validation, user ID extraction
├── http.js            # HTTP client with retry logic (exponential backoff)
├── duolingo.js        # Duolingo API integration (course, vocab, tags)
├── kanjiapi.js        # KanjiAPI enrichment (readings, meanings)
├── audio.js           # Audio downloader (batched, cached)
├── zip.js             # ZIP writer (minimal, no compression)
└── apkg.js            # APKG generator (SQLite + cards)

index.js               # Entry point with 7-stage orchestrator with timing
```

The pipeline runs **7 stages** in sequence:

```
1. [Fetch course data]     → Get your progress, skills, units
2. [Fetch vocabulary]      → Load all learned words from Duolingo API
3. [Resolve tags]          → Map each word to section & unit (batched requests)
4. [Enrich with readings]  → Query KanjiAPI for readings & detailed meanings
5. [Download audio]        → Batch download MP3 from Duolingo CDN
6. [Generate APKG]         → Create SQLite DB + ZIP archive
7. [Cleanup]               → Remove temporary files

✅ Result: duolingo_s3_u7.apkg (8.8 MB for 892 cards)
```

## 📋 Limitations & Roadmap

### Current Limitations
- **Japanese-only enrichment**: KanjiAPI lookup is Japanese-specific (other languages import without readings)
- **Duolingo rate limits**: 3-request bursts are safe; add `sleep()` delays if hitting 429s
- **APKG import**: Browser-based Anki Web (web.ankiweb.net) doesn't support import; use desktop Anki

### Future Improvements
- [ ] Support reading sources for other languages (Spanish, French, German)
- [ ] CLI flags for filtering (e.g., `--section 3 --unit 7` for specific units only)
- [ ] Image support (Duolingo includes images in some cards)
- [ ] Incremental updates (only fetch new words since last run)

## ❓ Troubleshooting

### "HTTP 403: Access Denied"
**Cause**: JWT token expired or invalid  
**Solution**: Get a fresh JWT token (see "Get Your Duolingo JWT Token" above)

### "ENOENT: no such file or directory, mkdir '/output'"
**Cause**: Output directory doesn't exist  
**Solution**: `mkdir -p output` or use Docker (auto-creates)

### "Module not found: 'node:sqlite'"
**Cause**: Node < 22  
**Solution**: Upgrade to Node 24+: `brew install node` or `nvm install 24`

### "Very slow audio download"
**Cause**: Network speed or Duolingo CDN latency  
**Solution**: Normal for 892 files (~40-50s). Use a stable internet connection.

## 🌍 Languages Tested

- ✅ **Japanese** (ja) — Full support (readings via KanjiAPI)
- ✅ **English** (en) — No readings, works great
- ✅ **Spanish** (es) — No readings, works great
- ❓ **Other**: Should work, but readings require language-specific enrichment

## 📄 License

MIT — Use freely, modify, distribute. See [LICENSE](LICENSE) file.
