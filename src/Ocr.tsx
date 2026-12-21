import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { IMAGE_ACCEPT, readImage, renderPdfPages, saveAsExt } from "./files";
import { apiAsk, ask, stopAsk, type ApiConfig } from "./llm";
import { store, type ModelKind } from "./store";

type Props = {
  ready: boolean;
  kind: ModelKind | null;
  vision: boolean;
  api: ApiConfig;
  onOpenModels: () => void;
  onOpenSettings: () => void;
  onOpenCanvas: (text: string, docName: string | null) => void;
  onSendToTranslate: (text: string, docName: string | null) => void;
};

type OcrPreset = {
  id: string;
  label: string;
  prompt: string;
  isJson?: boolean;
};

const PRESETS: OcrPreset[] = [
  {
    id: "receipt",
    label: "Fiskal chek → JSON",
    prompt:
      "Chekdagi barcha asosiy ma'lumotlarni JSON formatida chiqarib ber (store_name, address, stir, date, time, receipt_no, items, subtotal, qqs, total, payment_type, fiscal_sign).",
    isJson: true,
  },
  {
    id: "invoice",
    label: "Hisob-faktura → Jadval (MD)",
    prompt: "Ushbu hisob-faktura (jadval) mazmunini Markdown formatida aniq chiqar.",
  },
  {
    id: "article",
    label: "Maqola / Kitob → Markdown",
    prompt: "Ushbu hujjatdagi barcha matnni Markdown formatida aniq o'qib chiqar.",
  },
  {
    id: "article_2col",
    label: "2-ustunli gazeta → Markdown",
    prompt: "Ikki ustunli sahifadagi matnni to'g'ri o'qish tartibida Markdown formatida chiqar.",
  },
  {
    id: "official",
    label: "Rasmiy hujjat → Markdown",
    prompt: "Rasmiy hujjatdagi matnni tuzilishini saqlagan holda Markdown formatida chiqar.",
  },
  {
    id: "custom",
    label: "O'z ko'rsatmam",
    prompt: "",
  },
];

const MAX_SIDES = [896, 1280, 1536] as const;
const MAX_TOKENS_OPTIONS = [1024, 2048, 4096] as const;
const OCR_ACCEPT = `${IMAGE_ACCEPT},application/pdf,.pdf`;

/** Removes an empty `<think></think>` prefix (or full `<think>…</think>` block) emitted by GLM-OCR / reasoning models. */
function cleanOcrText(raw: string): string {
  let s = raw;
  if (s.startsWith("<think></think>")) {
    s = s.slice("<think></think>".length);
  }
  s = s.replace(/<think>[\s\S]*?<\/think>/g, "");
  return s.trimStart();
}

/** Strips optional ```json ... ``` fences around a JSON reply. */
function unwrapJsonFence(text: string): string {
  const t = text.trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1].trim() : t;
}

function tryFormatJson(text: string): { valid: boolean; formatted: string } {
  const raw = unwrapJsonFence(cleanOcrText(text)).trim();
  if (!raw) return { valid: false, formatted: "" };
  try {
    const parsed = JSON.parse(raw);
    return { valid: true, formatted: JSON.stringify(parsed, null, 2) };
  } catch {
    return { valid: false, formatted: raw };
  }
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Converts either a receipt JSON (`items` array) or a Markdown table into UTF-8 CSV (with BOM for Excel). */
function toCsv(text: string): string | null {
  const clean = cleanOcrText(text).trim();
  if (!clean) return null;

  // 1) Try JSON receipt items
  try {
    const parsed = JSON.parse(unwrapJsonFence(clean));
    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        const keys = Array.from(
          new Set<string>(
            parsed.items.flatMap((it: unknown) =>
              it && typeof it === "object" ? Object.keys(it as Record<string, unknown>) : ["value"],
            ),
          ),
        );
        const rows = [
          keys.map(csvCell).join(","),
          ...parsed.items.map((it: unknown) => {
            if (it && typeof it === "object") {
              const rec = it as Record<string, unknown>;
              return keys.map((k) => csvCell(rec[k])).join(",");
            }
            return csvCell(it);
          }),
        ];
        return "\uFEFF" + rows.join("\r\n");
      }
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
        const keys = Array.from(
          new Set<string>(parsed.flatMap((it: unknown) => (it && typeof it === "object" ? Object.keys(it as Record<string, unknown>) : []))),
        );
        const rows = [
          keys.map(csvCell).join(","),
          ...parsed.map((it: Record<string, unknown>) => keys.map((k) => csvCell(it[k])).join(",")),
        ];
        return "\uFEFF" + rows.join("\r\n");
      }
      // Flat object fallback
      const entries = Object.entries(parsed as Record<string, unknown>);
      if (entries.length > 0) {
        return "\uFEFF" + ["field,value", ...entries.map(([k, v]) => `${csvCell(k)},${csvCell(v)}`)].join("\r\n");
      }
    }
  } catch {
    /* not JSON, try Markdown table */
  }

  // 2) Try Markdown table lines
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|") && l.endsWith("|"));
  const dataLines = lines.filter((l) => !/^\|[\s:|-]+\|$/.test(l));
  if (dataLines.length > 0) {
    const rows = dataLines.map((l) =>
      l
        .slice(1, -1)
        .split("|")
        .map((c) => csvCell(c.trim()))
        .join(","),
    );
    return "\uFEFF" + rows.join("\r\n");
  }

  return null;
}

function baseName(fileName: string | null): string {
  if (!fileName) return "ocr-natija";
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export default function Ocr({ ready, kind, vision, api, onOpenModels, onOpenSettings, onOpenCanvas, onSendToTranslate }: Props) {
  const [presetId, setPresetId] = useState(() => store.get("ocr.preset") ?? "receipt");
  const [customPrompt, setCustomPrompt] = useState(() => store.get("ocr.customPrompt") ?? "");
  const [maxSide, setMaxSide] = useState<number>(() => {
    const v = store.number("ocr.maxSide", 1280);
    return MAX_SIDES.includes(v as (typeof MAX_SIDES)[number]) ? v : 1280;
  });
  const [maxTokens, setMaxTokens] = useState<number>(() => {
    const v = store.number("ocr.maxTokens", 2048);
    return MAX_TOKENS_OPTIONS.includes(v as (typeof MAX_TOKENS_OPTIONS)[number]) ? v : 2048;
  });

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [docName, setDocName] = useState<string | null>(null);
  const [pages, setPages] = useState<{ page: number; dataUrl: string }[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [allPages, setAllPages] = useState(false);

  const [output, setOutput] = useState("");
  const [jsonValid, setJsonValid] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<string>("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const promptText = preset.id === "custom" ? customPrompt.trim() : preset.prompt;
  const apiOk = api.enabled && !!api.baseUrl.trim() && !!api.model.trim();
  const visionOk = ready && kind === "chat" && vision;
  const canRun = apiOk || visionOk;
  const currentPage = pages[pageIdx] ?? null;

  useEffect(() => store.set("ocr.preset", presetId), [presetId]);
  useEffect(() => store.set("ocr.customPrompt", customPrompt), [customPrompt]);
  useEffect(() => store.set("ocr.maxSide", String(maxSide)), [maxSide]);
  useEffect(() => store.set("ocr.maxTokens", String(maxTokens)), [maxTokens]);

  async function encodeSource(file: File, side: number) {
    setPreparing(true);
    setError("");
    setNotice("");
    try {
      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      if (isPdf) {
        const rendered = await renderPdfPages(file, side);
        if (rendered.length === 0) throw new Error(`${file.name}: sahifalar topilmadi.`);
        setPages(rendered);
        setPageIdx(0);
      } else if (file.type.startsWith("image/")) {
        const dataUrl = await readImage(file, side);
        setPages([{ page: 1, dataUrl }]);
        setPageIdx(0);
      } else {
        throw new Error(`${file.name}: faqat rasm (PNG/JPG/WebP…) yoki PDF fayl qo'llanadi.`);
      }
      setDocName(file.name);
      setSourceFile(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPreparing(false);
    }
  }

  function changeMaxSide(next: number) {
    setMaxSide(next);
    if (sourceFile) encodeSource(sourceFile, next);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) encodeSource(f, maxSide);
  }

  function onPaste(e: ClipboardEvent) {
    const items = Array.from(e.clipboardData.items);
    const imgItem = items.find((i) => i.type.startsWith("image/"));
    if (!imgItem) return;
    const f = imgItem.getAsFile();
    if (!f) return;
    e.preventDefault();
    const named = f.name ? f : new File([f], "clipboard.png", { type: f.type });
    encodeSource(named, maxSide);
  }

  function clearAll() {
    setSourceFile(null);
    setDocName(null);
    setPages([]);
    setPageIdx(0);
    setOutput("");
    setJsonValid(null);
    setError("");
    setNotice("");
    setProgress("");
  }

  async function runOcr() {
    if (!canRun || busy || preparing || !currentPage || !promptText) return;
    setBusy(true);
    setError("");
    setNotice("");
    setOutput("");
    setJsonValid(null);
    cancelRef.current = false;

    const targetPages = allPages && pages.length > 1 ? pages : [currentPage];
    const results: string[] = [];

    try {
      for (let i = 0; i < targetPages.length; i++) {
        if (cancelRef.current) break;
        const p = targetPages[i];
        setProgress(targetPages.length > 1 ? `Sahifa ${p.page} / ${pages.length}` : "");
        const reqOpts = {
          images: [p.dataUrl],
          temperature: 0,
          maxTokens,
          onText: (soFar: string) => {
            const cleaned = cleanOcrText(soFar);
            if (targetPages.length === 1) {
              setOutput(cleaned);
            } else {
              setOutput([...results, `## Sahifa ${p.page}\n\n${cleaned}`].join("\n\n---\n\n"));
            }
          },
        };
        const raw = apiOk ? await apiAsk(api, promptText, reqOpts) : await ask(promptText, reqOpts);
        const cleaned = cleanOcrText(raw).trim();
        if (targetPages.length === 1) {
          if (preset.isJson) {
            const checked = tryFormatJson(cleaned);
            setOutput(checked.formatted);
            setJsonValid(checked.valid);
          } else {
            setOutput(cleaned);
          }
        } else {
          results.push(`## Sahifa ${p.page}\n\n${cleaned}`);
          setOutput(results.join("\n\n---\n\n"));
        }
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  function stop() {
    cancelRef.current = true;
    stopAsk();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  async function saveAs(ext: "json" | "md" | "txt" | "csv") {
    if (!output.trim()) return;
    setError("");
    setNotice("");
    const name = `${baseName(docName)}.${ext}`;
    try {
      if (ext === "csv") {
        const csv = toCsv(output);
        if (!csv) {
          setError("CSV ga o'girish uchun JSON ro'yxat yoki Markdown jadval topilmadi.");
          return;
        }
        if (await saveAsExt(csv, name, "CSV (Excel)", "csv")) setNotice(`Saqlandi: ${name} ✓`);
        return;
      }
      const label = ext === "json" ? "JSON" : ext === "md" ? "Markdown" : "Matn";
      if (await saveAsExt(output, name, label, ext)) setNotice(`Saqlandi: ${name} ✓`);
    } catch (e) {
      setError(String(e));
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runOcr();
    }
  }

  return (
    <div className="ocr-wrap" onPaste={onPaste} onKeyDown={onKeyDown}>
      {!canRun && (
        <div className="notice">
          <b>OCR</b> rejimi uchun asosiy tavsiya — <b>Bitik AI 1</b> modeli (alohida yuklab olinadi) va uning{" "}
          <code>mmproj</code> fayli kerak, yoki API orqali ulaning.{" "}
          <button className="link inline" onClick={onOpenModels}>
            Modellar
          </button>{" "}
          bo'limidan <b>Bitik AI 1</b> ni yuklab oling yoki{" "}
          <button className="link inline" onClick={onOpenSettings}>
            Sozlamalar
          </button>{" "}
          da API ni yoqing.
        </div>
      )}
      {error && <pre className="error">{error}</pre>}
      {notice && <div className="notice">{notice}</div>}

      <div className="ocr-bar">
        <label className="ocr-field">
          <span>Rejim</span>
          <select value={presetId} onChange={(e) => setPresetId(e.target.value)} disabled={busy}>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="ocr-field" title="Mayda shriftli va ko'p ustunli kirill sahifalar uchun 1280 tavsiya etiladi">
          <span>O'lcham</span>
          <select value={maxSide} onChange={(e) => changeMaxSide(Number(e.target.value))} disabled={busy || preparing}>
            {MAX_SIDES.map((s) => (
              <option key={s} value={s}>
                {s} px{s === 1280 ? " (tavsiya)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="ocr-field">
          <span>Max token</span>
          <select value={maxTokens} onChange={(e) => setMaxTokens(Number(e.target.value))} disabled={busy}>
            {MAX_TOKENS_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {pages.length > 1 && (
          <label className="gpu" title="PDF ning barcha sahifalarini ketma-ket o'qish">
            <input type="checkbox" checked={allPages} onChange={(e) => setAllPages(e.target.checked)} disabled={busy} />
            Barcha sahifalar ({pages.length})
          </label>
        )}
      </div>

      {preset.id === "custom" && (
        <textarea
          className="ocr-prompt"
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          placeholder="OCR uchun o'z ko'rsatmangizni yozing…"
          rows={2}
          disabled={busy}
        />
      )}

      <main className="ocr-panes">
        <section
          className={`pane${dragOver ? " drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <div className="pane-head">
            <span>Rasm / PDF</span>
            <span className="head-actions">
              <button className="link" onClick={() => fileInput.current?.click()} disabled={busy || preparing}>
                Fayl ochish
              </button>
              {currentPage && (
                <button className="link" onClick={clearAll} disabled={busy}>
                  Tozalash
                </button>
              )}
            </span>
          </div>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept={OCR_ACCEPT}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) encodeSource(f, maxSide);
              e.target.value = "";
            }}
          />
          {currentPage ? (
            <div className="image-src">
              <img src={currentPage.dataUrl} alt={docName ?? "OCR rasm"} />
            </div>
          ) : (
            <div className="ocr-drop muted" onClick={() => fileInput.current?.click()}>
              {preparing ? "Tayyorlanmoqda…" : "Rasm yoki PDF faylni bu yerga tashlang, tanlang yoki Ctrl+V bosing"}
            </div>
          )}
          <div className="pane-foot">
            <span className="muted">
              {docName ? `${docName} · max ${maxSide}px` : "PNG, JPG, WebP, PDF"}
            </span>
            {pages.length > 1 && (
              <span className="head-actions">
                <button className="link" disabled={pageIdx <= 0 || busy} onClick={() => setPageIdx((i) => Math.max(0, i - 1))}>
                  ←
                </button>
                <span className="muted">
                  {pageIdx + 1} / {pages.length}
                </span>
                <button
                  className="link"
                  disabled={pageIdx >= pages.length - 1 || busy}
                  onClick={() => setPageIdx((i) => Math.min(pages.length - 1, i + 1))}
                >
                  →
                </button>
              </span>
            )}
          </div>
        </section>

        <section className="pane">
          <div className="pane-head">
            <span>
              Natija{" "}
              {jsonValid === true && <span className="tag fit-good">JSON to'g'ri</span>}
              {jsonValid === false && <span className="tag fit-big">JSON xato</span>}
            </span>
            {output && !busy && (
              <span className="head-actions">
                <button className="link" onClick={() => onSendToTranslate(output, docName)} title="Natijani Tarjimonga yuborish">
                  Tarjimonga
                </button>
                <button className="link" onClick={() => onOpenCanvas(output, docName)} title="Natijani Canvas'da ochish">
                  Canvas'da
                </button>
              </span>
            )}
          </div>
          <textarea
            value={output}
            onChange={(e) => setOutput(e.target.value)}
            placeholder="OCR natijasi shu yerda chiqadi…"
            spellCheck={false}
          />
          <div className="pane-foot">
            <span className="muted">{progress || (output ? `${output.length} belgi` : "")}</span>
            {output && !busy && (
              <span className="head-actions">
                <button className="link" onClick={() => saveAs("json")}>
                  .json
                </button>
                <button className="link" onClick={() => saveAs("md")}>
                  .md
                </button>
                <button className="link" onClick={() => saveAs("txt")}>
                  .txt
                </button>
                <button className="link" onClick={() => saveAs("csv")} title="Excel uchun CSV">
                  .csv
                </button>
                <button className="link" onClick={copy}>
                  {copied ? "Nusxalandi ✓" : "Nusxalash"}
                </button>
              </span>
            )}
          </div>
        </section>
      </main>

      <footer className="bottom">
        <span className="muted hint">
          Ctrl + Enter — OCR · {apiOk ? `API: ${api.model}` : "Lokal (llama.cpp)"} · temperature: 0
        </span>
        {busy ? (
          <button className="primary" onClick={stop}>
            To'xtatish
          </button>
        ) : (
          <button className="primary" onClick={runOcr} disabled={!canRun || !currentPage || preparing || !promptText}>
            O'qib olish (OCR)
          </button>
        )}
      </footer>
    </div>
  );
}
