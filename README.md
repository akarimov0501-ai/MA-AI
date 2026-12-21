# MA AI — Offline Tarjima · OCR · Chat · Canvas

> **English:** MA AI (formerly MA Tarjimon) is a free, offline desktop app for Windows and macOS featuring **Translation**, **Uzbek OCR (BitikAI)**, **Chat**, and **Canvas**. It runs local GGUF models with `llama.cpp`, so no internet is needed and your documents never leave your computer.

## Yuklab olish

Windows (`.exe`) va macOS (`.dmg`) o'rnatuvchilari **Actions → Build installers** sahifasidagi eng so'nggi muvaffaqiyatli build'ning **Artifacts** bo'limida joylashgan (`MA-AI-windows-x64`, `MA-AI-macos-arm64`, `MA-AI-macos-x64`). Ishga tushirgandan keyin **Modellar** bo'limidan `.gguf` modelni yuklab oling yoki **Model tanlash** tugmasi bilan kompyuteringizdagi faylni tanlang.

## Ilova haqida

- **Platformalar:** Windows (x64), macOS (Apple Silicon)
- **Texnologiya:** Tauri 2 + React + `llama.cpp` (`llama-server`)
- **Maxfiylik:** barcha tarjima, OCR va suhbatlar kompyuteringizning o'zida bajariladi, internet kerak emas.
- **Moslik:** eski `MA Tarjimon` foydalanuvchilarining sozlamalari, yuklab olingan modellari va HF tokeni saqlanib qoladi (`identifier: uz.ma.tarjimon`).

## Rejimlar

Yuqori menyuda **`Tarjimon · OCR · Chat · Canvas · Modellar`** joylashgan. Hammasi bitta yuklangan modeldan foydalanadi, rejim almashtirilganda matn va suhbat saqlanib qoladi.

- **Tarjimon:** ikki oyna, til tanlash, uzun matnni bo'laklab tarjima qilish. Fayl ochish/tashlash (`.txt`, `.md`, `.docx`, `.pdf`, `.srt`, `.vtt`…), natijani saqlash, ovozda tinglash, Canvas'da ochish. Rasmni tushunadigan model bilan rasmdagi matnni tarjima qilish. TranslateGemma (`en ⇄ uz`) va umumiy modellar (20 ta til) bilan ishlaydi.
- **OCR (`BitikAI`):** rasm (PNG/JPG/WebP…) va skanerlangan **PDF** hujjatlarni sahifama-sahifa o'qish.
  - Kiritish: fayl tanlash, **drag-and-drop**, **`Ctrl+V`** (clipboard).
  - O'lcham moslash (`max_side`): **`1280 px`** (standart — mayda shriftli va ko'p ustunli kirill sahifalarda `896` ga nisbatan keskin aniqroq), shuningdek `896` va `1536`.
  - 5 ta tayyor rejim: **Fiskal chek → JSON**, **Hisob-faktura → Jadval (MD)**, **Maqola / Kitob → Markdown**, **2-ustunli gazeta → Markdown**, **Rasmiy hujjat → Markdown** + **O'z ko'rsatmam**.
  - Deterministik chiqish (`temperature: 0`, `max_tokens: 1024/2048/4096`), `<think></think>` prefiksini tozalash, JSON validatsiya (`JSON to'g'ri` / `JSON xato`).
  - Eksport va uzatish: **`.json`**, **`.md`**, **`.txt`**, **`.csv`** (Excel uchun UTF-8 BOM bilan), nusxalash, **Tarjimonga yuborish** (`OCR → Tarjimon`) va **Canvas'da ochish** (`OCR → Canvas`).
  - *Asosiy OCR tavsiyasi:* **`Bitik AI 1`** ([`Muhammadaziz3101/BitikAI-v1-gguf`](https://huggingface.co/Muhammadaziz3101/BitikAI-v1-gguf)) — `MA AI` o'rnatuvchisi ichiga qo'shilmaydi, **Modellar** bo'limidan alohida yuklab olinadi.
  - *API orqali ulanish:* **Sozlamalar** bo'limida OpenAI-mos API (`Base URL`, `Model`, OS keychain'da saqlanadigan `API kalit`) yoqib, tashqi yoki lokal server (vLLM, Ollama, Bitik AI API) orqali ham OCR ishlatish mumkin.
  - *B2B / yuqori aniqlik:* yopiq **`BitikAI v4` (96.4%)** modeli HF token (Credential Manager / Keychain) orqali ruxsati bor mijozlar uchun yuklanadi.
- **Chat:** streaming suhbat, system prompt, temperature, "o'ylash" rejimi, fayl/rasm/audio biriktirish, mikrofon (16 kHz WAV), ovozli suhbat.
- **Canvas:** hujjat muharriri, belgilangan qismga amallar (tarjima, imlo, rasmiyroq, soddaroq, qisqartirish, kengaytirish, o'z ko'rsatmangiz), 50 tagacha versiya (Orqaga/Oldinga).
- **Modellar:** Hugging Face'dan GGUF qidirish, RAM'ga moslik va tavsiya, `mmproj` ni avtomatik yuklash, uzilgan yuklashni davom ettirish, mahalliy kutubxona va xavfsiz HF token saqlash.

## `BitikAI` OCR benchmark (`max_side=896`)

| Model | `dataset_realistic_80` | `dataset_stress_100` | Chek o'xshashlik | Chek JSON |
| :--- | :---: | :---: | :---: | :---: |
| **`BitikAI v4` (50k, yopiq)** | **96.4%** | **89.6%** | **99.9% / 99.5%** | **100%** |
| `BitikAI v3` (10k) | 96.1% | 89.0% | 99.9% / 99.3% | 100% |
| `BitikAI v2` (5k / 2.4k FT) | 93.3% | — | 99.9% / — | 100% |
| `BitikAI v1` (Lite, ochiq) | 65.7% | — | 86.2% / — | 75% |
| `Uzhi-AI/Uzhi-OCR-Luma-3.1` | 71.0% | — | 48.2% / — | 100% |
| `zai-org/GLM-OCR` *(base)* | 53.9% | — | 58.8% / — | 75% |
| `Saidakmal/GLM-OCR-uz` | 49.3% | — | 43.8% / — | 75% |

> **O'lcham (`max_side`) ta'siri:** zich kirill sahifalarda `BitikAI v4` da faqat inference o'lchamini `896 → 1280` ga oshirganda aniqlik **70.7% → 94.1%** (`+23.4%`) va **47.9% → 83.8%** (`+35.9%`) ga o'sgan. Shuning uchun `MA AI` OCR rejimida standart qiymat **`1280 px`**.

## O'rnatuvchilarni yasash (GitHub Actions)

1. **Actions → Build installers → Run workflow** ni bosing (`main` ga har push'da ham ishlaydi).
2. Artifact'lar:
   - `MA-AI-windows-x64` → `.exe` o'rnatuvchi
   - `MA-AI-macos-arm64` → `.dmg` (Apple Silicon)

Muayyan `llama.cpp` versiyasini qotirish uchun Run workflow oynasida `llama_tag` ni kiriting.

## Mahalliy ishlab chiqish

Kerak bo'ladi: Node 20+, Rust (stable), Windows'da WebView2, Mac'da Xcode Command Line Tools.

```bash
npm install
npm run fetch-llama          # llama-server'ni src-tauri/resources/llama/ ga yuklaydi
npx tauri icon app-icon.png  # ikonkalarni yaratadi (bir marta)
npm run tauri dev            # dasturni ochadi
npm run tauri build          # o'rnatuvchi yasaydi
```

## Asosiy fayllar

| Fayl | Vazifasi |
|---|---|
| `src/App.tsx` | Asosiy oyna: `Tarjimon · OCR · Chat · Canvas · Modellar`, model va `mmproj` tanlash, sozlamalar |
| `src/Translator.tsx` | Tarjimon rejimi: til tanlash, bo'laklab tarjima, fayl/rasm, OCR dan qabul qilish |
| `src/Ocr.tsx` | OCR rejimi: `max_side=1280`, 5 prompt + custom, PDF render, JSON tekshirish, `.json/.md/.txt/.csv` eksport |
| `src/Chat.tsx` | Chat rejimi: streaming suhbat, fayl/rasm/audio, mikrofon, ovozli suhbat |
| `src/Canvas.tsx` | Canvas rejimi: hujjat muharriri, belgilangan qismga amallar, versiyalar |
| `src/files.ts` | Fayl o'qish (`txt/docx/pdf/srt`), PDF→rasm, rasm masshtablash, audio→WAV, TTS, saqlash |
| `src/llm.ts` | Modelga bir martalik so'rov (`temperature`, `maxTokens`, streaming) |
| `src/Models.tsx` | Modellar bo'limi: HF qidiruv, `BitikAI` va tavsiya etilgan modellar, yuklab olish, token |
| `src/quant.ts` | Kvantni aniqlash, RAM'ga moslik va tavsiya |
| `src-tauri/src/lib.rs` | `llama-server` boshqaruvi, `translate`, streaming `chat` (`max_tokens` bilan), `save_file` |
| `src-tauri/src/hf.rs` | Hugging Face API, davom ettiriladigan yuklab olish, keychain token |
| `.github/workflows/build.yml` | Windows va macOS o'rnatuvchilarini yasash (`MA-AI-*`) |
