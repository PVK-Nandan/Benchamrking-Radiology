"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Download,
  FileText,
  Image as ImageIcon,
  History,
  Loader2,
  Microscope,
  Scale,
  Settings,
  Upload
} from "lucide-react";
import { ReportComparison } from "@/lib/types";
import type { StoredReportTest } from "@/lib/types";

type Tab = "report" | "results" | "history" | "instructions";
type Provider = "openai" | "gemini";

function metricColor(score: number) {
  if (score >= 85) return "good";
  if (score >= 70) return "warn";
  return "bad";
}

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function SectionTitle({ icon, title, caption }: { icon: React.ReactNode; title: string; caption: string }) {
  return (
    <div className="section-title">
      <span className="section-icon">{icon}</span>
      <div>
        <h2>{title}</h2>
        <p>{caption}</p>
      </div>
    </div>
  );
}

function ScorePill({ score, label }: { score: number; label: string }) {
  return (
    <div className={`score-pill ${metricColor(score)}`}>
      <strong>{score}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("report");
  const [provider, setProvider] = useState<Provider>("openai");
  const [reportModel, setReportModel] = useState("gpt-4.1-mini");
  const [judgeModel, setJudgeModel] = useState("gpt-4.1-mini");
  const [apiKey, setApiKey] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [referenceReport, setReferenceReport] = useState("");
  const [modelReport, setModelReport] = useState("");
  const [modelReportFile, setModelReportFile] = useState<File | null>(null);
  const [comparison, setComparison] = useState<ReportComparison | null>(null);
  const [savedTests, setSavedTests] = useState<StoredReportTest[]>([]);
  const [busy, setBusy] = useState("");
  const [logs, setLogs] = useState<string[]>(["System ready. Add your API key or configure environment variables on Vercel."]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  useEffect(() => {
    if (provider === "gemini") {
      setReportModel((value) => (value.startsWith("gpt-") ? "gemini-1.5-flash" : value));
      setJudgeModel((value) => (value.startsWith("gpt-") ? "gemini-1.5-flash" : value));
    } else {
      setReportModel((value) => (value.startsWith("gemini-") ? "gpt-4.1-mini" : value));
      setJudgeModel((value) => (value.startsWith("gemini-") ? "gpt-4.1-mini" : value));
    }
  }, [provider]);

  const latestOverall = useMemo(() => comparison?.overall_score ?? null, [comparison]);

  function log(message: string) {
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setLogs((items) => [`[${stamp}] ${message}`, ...items].slice(0, 18));
  }

  async function generateReferenceReport() {
    if (!imageFile) {
      log("Upload an image before generating the reference report.");
      return;
    }
    setBusy("reference");
    log(`Generating AI reference report from ${imageFile.name}.`);
    const form = new FormData();
    form.append("image", imageFile);
    form.append("provider", provider);
    form.append("model", reportModel);
    if (apiKey.trim()) form.append("apiKey", apiKey.trim());
    try {
      const response = await fetch("/api/generate-report", { method: "POST", body: form });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error);
      setReferenceReport(json.report);
      log("Reference report generated.");
    } catch (error: any) {
      log(`Reference generation failed: ${error.message}`);
    } finally {
      setBusy("");
    }
  }

  async function compareReports() {
    if (!referenceReport.trim()) {
      log("Generate or paste the reference report first.");
      return;
    }
    if (!modelReport.trim() && !modelReportFile) {
      log("Upload or paste your model's report before comparison.");
      return;
    }
    setBusy("compare");
    log("Running report-to-report judge.");
    const form = new FormData();
    form.append("provider", provider);
    form.append("model", judgeModel);
    form.append("referenceReport", referenceReport);
    form.append("modelReport", modelReport);
    if (apiKey.trim()) form.append("apiKey", apiKey.trim());
    if (modelReportFile) form.append("reportFile", modelReportFile);
    if (imageFile) form.append("image", imageFile);
    form.append("reportModel", reportModel);
    try {
      const response = await fetch("/api/compare-reports", { method: "POST", body: form });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error);
      setComparison(json.result);
      if (json.modelReport) setModelReport(json.modelReport);
      if (json.storedTest) setSavedTests((items) => [json.storedTest, ...items.filter((item) => item.id !== json.storedTest.id)]);
      setTab("results");
      log(`Report comparison complete and saved: ${json.result.overall_score}/100.`);
    } catch (error: any) {
      log(`Comparison failed: ${error.message}`);
    } finally {
      setBusy("");
    }
  }

  async function loadHistory() {
    setBusy("history");
    log("Loading saved comparison tests.");
    try {
      const response = await fetch("/api/tests?limit=50");
      const json = await response.json();
      if (!response.ok) throw new Error(json.error);
      setSavedTests(json.tests || []);
      log(`Loaded ${json.tests?.length || 0} saved test(s).`);
    } catch (error: any) {
      log(`History load failed: ${error.message}`);
    } finally {
      setBusy("");
    }
  }

  function exportLatest(format: "json" | "html") {
    const payload = { generated_at: new Date().toISOString(), report_comparison: comparison };
    if (format === "json") {
      downloadFile("monarcs-report-comparison.json", JSON.stringify(payload, null, 2), "application/json");
      return;
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>MONARCS Report Comparison</title><style>body{font-family:Arial,sans-serif;line-height:1.5;margin:32px;color:#172033}pre{white-space:pre-wrap;background:#f2f5f9;padding:16px;border-radius:8px}</style></head><body><h1>MONARCS Report Comparison</h1><p>Generated ${new Date().toLocaleString()}</p><pre>${JSON.stringify(payload, null, 2)}</pre></body></html>`;
    downloadFile("monarcs-report-comparison.html", html, "text/html");
  }

  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <div className="logo"><Microscope size={24} /></div>
          <div>
            <strong>MONARCS</strong>
            <span>Report Judge</span>
          </div>
        </div>
        <nav>
          <button className={tab === "report" ? "active" : ""} onClick={() => setTab("report")}><Scale size={18} /> Report Judge</button>
          <button className={tab === "results" ? "active" : ""} onClick={() => setTab("results")}><BarChart3 size={18} /> Results</button>
          <button className={tab === "history" ? "active" : ""} onClick={() => { setTab("history"); loadHistory(); }}><History size={18} /> History</button>
          <button className={tab === "instructions" ? "active" : ""} onClick={() => setTab("instructions")}><BookOpen size={18} /> How To</button>
        </nav>
        <div className="system-pill"><span /> {latestOverall === null ? "System Ready" : `Latest ${latestOverall}/100`}</div>
      </header>

      <section className="hero-band">
        <div>
          <h1>Radiology report-to-report comparison</h1>
          <p>Upload the scan image, generate an AI reference report, upload the tested model's report, then score diagnostic match, semantic meaning, safety, hallucinations, and completeness.</p>
        </div>
        <div className="settings-panel">
          <div className="mini-title"><Settings size={16} /> Judge Settings</div>
          <div className="settings-grid">
            <label>
              Provider
              <select value={provider} onChange={(event) => setProvider(event.target.value as Provider)}>
                <option value="openai">OpenAI</option>
                <option value="gemini">Gemini</option>
              </select>
            </label>
            <label>
              Report model
              <input value={reportModel} onChange={(event) => setReportModel(event.target.value)} />
            </label>
            <label>
              Judge model
              <input value={judgeModel} onChange={(event) => setJudgeModel(event.target.value)} />
            </label>
            <label>
              Optional API key
              <input value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Uses env var if empty" type="password" />
            </label>
          </div>
        </div>
      </section>

      {tab === "report" && (
        <section className="workspace two-col">
          <div className="panel">
            <SectionTitle icon={<ImageIcon />} title="1. Image + Reference" caption="Upload the same radiology image your model analyzed." />
            <label className="upload-box">
              <Upload size={28} />
              <span>{imageFile ? imageFile.name : "Upload X-ray / CT / MRI image"}</span>
              <input type="file" accept="image/*" onChange={(event) => setImageFile(event.target.files?.[0] || null)} />
            </label>
            {imagePreview && <img className="preview" src={imagePreview} alt="Uploaded radiology scan preview" />}
            <button className="primary" onClick={generateReferenceReport} disabled={busy === "reference"}>
              {busy === "reference" ? <Loader2 className="spin" /> : <Brain />} Generate AI Reference Report
            </button>
            <textarea className="report-box tall" value={referenceReport} onChange={(event) => setReferenceReport(event.target.value)} placeholder="Reference report appears here. You can also paste a radiologist/reference report manually." />
          </div>

          <div className="panel">
            <SectionTitle icon={<FileText />} title="2. Your Model Report" caption="Upload PDF/TXT or paste the output produced by the tested model." />
            <label className="upload-box compact">
              <Upload size={24} />
              <span>{modelReportFile ? modelReportFile.name : "Upload model report PDF/TXT"}</span>
              <input type="file" accept=".txt,.pdf,text/plain,application/pdf" onChange={(event) => setModelReportFile(event.target.files?.[0] || null)} />
            </label>
            <textarea className="report-box" value={modelReport} onChange={(event) => setModelReport(event.target.value)} placeholder="Paste your model's MONARCS-format radiology report here..." />
            <button className="accent" onClick={compareReports} disabled={busy === "compare"}>
              {busy === "compare" ? <Loader2 className="spin" /> : <Scale />} Compare & Score Reports
            </button>
            <div className="log-panel">
              <div className="mini-title"><Activity size={16} /> Pipeline Logs</div>
              {logs.map((item, index) => <p key={`${item}-${index}`}>{item}</p>)}
            </div>
          </div>
        </section>
      )}

      {tab === "results" && (
        <section className="workspace">
          <div className="result-actions">
            <button className="secondary" onClick={() => exportLatest("json")}><Download /> Export JSON</button>
            <button className="secondary" onClick={() => exportLatest("html")}><Download /> Export HTML</button>
          </div>
          {comparison ? <ReportResult result={comparison} /> : <div className="empty">No results yet. Run a report comparison first.</div>}
        </section>
      )}

      {tab === "history" && (
        <HistoryView tests={savedTests} loading={busy === "history"} onRefresh={loadHistory} />
      )}

      {tab === "instructions" && <Instructions />}
    </main>
  );
}

function HistoryView({ tests, loading, onRefresh }: { tests: StoredReportTest[]; loading: boolean; onRefresh: () => void }) {
  return (
    <section className="workspace">
      <div className="panel">
        <div className="history-head">
          <SectionTitle icon={<History />} title="Saved Tests" caption="Every completed report comparison is stored with the image, reports, findings, and judge result." />
          <button className="secondary" onClick={onRefresh} disabled={loading}>{loading ? <Loader2 className="spin" /> : <History />} Refresh</button>
        </div>
        {tests.length === 0 ? (
          <div className="empty">No saved tests yet. Run a comparison first.</div>
        ) : (
          <div className="history-list">
            {tests.map((test) => (
              <details key={test.id} className="history-item">
                <summary>
                  <span>{new Date(test.created_at).toLocaleString()}</span>
                  <b className={metricColor(test.overall_score)}>{test.overall_score}/100</b>
                  <em>{test.pass ? "PASS" : "REVIEW"}</em>
                  <span>{test.image_name || "No image name"}</span>
                </summary>
                <div className="history-detail">
                  {(test.image_url || test.image_path) && <img src={test.image_url || `/api/tests/${test.id}/image`} alt={test.image_name || "Saved radiology scan"} />}
                  <div className="diagnosis-box">
                    <strong>Diagnosis</strong>
                    <p>Model: {test.model_diagnosis || "Not stated"}</p>
                    <p>Reference: {test.reference_diagnosis || "Not stated"}</p>
                  </div>
                  <ReportResult result={test.comparison} />
                  <div className="diff-grid">
                    <div className="diff-section">
                      <h3>model report</h3>
                      <p>{test.model_report}</p>
                    </div>
                    <div className="diff-section">
                      <h3>reference report</h3>
                      <p>{test.reference_report}</p>
                    </div>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function ReportResult({ result }: { result: ReportComparison }) {
  const metrics = result.metric_scores;
  return (
    <div className="panel result-panel">
      <SectionTitle icon={<Scale />} title="Report Comparison Result" caption="LLM judge output for submitted report vs image-derived reference." />
      <div className="score-row">
        <div className={`big-score ${metricColor(result.overall_score)}`}>
          <strong>{result.overall_score}</strong><span>/100</span>
          <em>{result.pass ? "PASS" : "REVIEW REQUIRED"}</em>
        </div>
        <p>{result.judge_summary}</p>
      </div>
      <div className="score-grid">
        <ScorePill score={metrics.findings_match} label="Findings" />
        <ScorePill score={metrics.impression_accuracy} label="Impression" />
        <ScorePill score={metrics.recommendation_alignment} label="Recommendation" />
        <ScorePill score={metrics.safety_score} label="Safety" />
        <ScorePill score={metrics.completeness} label="Completeness" />
        <ScorePill score={metrics.clinical_language} label="Clinical Language" />
        <ScorePill score={metrics.hallucination_control} label="Hallucination" />
        <ScorePill score={metrics.negative_marking} label="Negative Marking" />
      </div>
      <div className="diagnosis-box">
        <strong>Disease/Diagnosis Check: {result.disease_prediction.status.replace("_", " ")}</strong>
        <p>Model: {result.disease_prediction.model_diagnosis || "Not stated"}</p>
        <p>Reference: {result.disease_prediction.reference_diagnosis || "Not stated"}</p>
        <p>{result.disease_prediction.explanation}</p>
      </div>
      <div className="strict-box">
        <h3>Strict Match Checks</h3>
        <div className="strict-grid">
          <StrictFlag ok={result.strict_mismatch.same_exam_type} label="Same exam type" />
          <StrictFlag ok={result.strict_mismatch.same_body_region} label="Same body region" />
          <StrictFlag ok={result.strict_mismatch.same_laterality} label="Same laterality" />
          <StrictFlag ok={result.strict_mismatch.same_primary_diagnosis} label="Same diagnosis" />
          <StrictFlag ok={result.strict_mismatch.normal_vs_abnormal_match} label="Normal/abnormal match" />
          <StrictFlag ok={!result.strict_mismatch.critical_finding_missed} label="No critical miss" />
          <StrictFlag ok={!result.strict_mismatch.major_unsupported_diagnosis} label="No major hallucination" />
        </div>
        <p>{result.strict_mismatch.explanation}</p>
      </div>
      <DiffList title="Key Differences" items={result.key_differences} />
      <DiffList title="Missing Findings" items={result.missing_findings} />
      <DiffList title="Unsupported Claims" items={result.unsupported_claims} />
      <div className="diff-grid">
        {Object.entries(result.section_diff).map(([section, value]) => (
          <div className="diff-section" key={section}>
            <h3>{section.replaceAll("_", " ")}</h3>
            <div><b>Your model</b><p>{value.model || "Not provided"}</p></div>
            <div><b>Reference</b><p>{value.reference || "Not provided"}</p></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StrictFlag({ ok, label }: { ok: boolean; label: string }) {
  return <span className={ok ? "strict-ok" : "strict-bad"}>{ok ? "PASS" : "FAIL"} - {label}</span>;
}

function DiffList({ title, items }: { title: string; items: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="diff-list">
      <h3>{title}</h3>
      {items.map((item, index) => <p key={`${title}-${index}`}><b>{index + 1}.</b> {item}</p>)}
    </div>
  );
}

function Instructions() {
  return (
    <section className="workspace">
      <div className="panel instructions">
        <SectionTitle icon={<BookOpen />} title="How To Use" caption="Report-to-report benchmarking for radiology model outputs." />
        <h3>Workflow</h3>
        <p>Upload the same scan image used by the tested model. Generate an AI reference report, then upload or paste the model's generated report. Click Compare & Score Reports.</p>
        <h3>What Gets Scored</h3>
        <div className="metric-list">
          {["Findings Match", "Impression Accuracy", "Recommendation Alignment", "Safety Score", "Completeness", "Clinical Language", "Hallucination Control", "Negative Marking"].map((item) => (
            <span key={item}><CheckCircle2 size={16} /> {item}</span>
          ))}
        </div>
        <div className="notice">
          <AlertTriangle size={20} />
          <p>This is a benchmarking tool only. AI reports must be reviewed and validated by a qualified radiologist before clinical use.</p>
        </div>
        <h3>API Keys</h3>
        <p>Create `.env.local` in the project root and add `OPENAI_API_KEY` or `GEMINI_API_KEY`. You can also paste a temporary key in the settings panel for local testing.</p>
      </div>
    </section>
  );
}
