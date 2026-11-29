import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, FileJson, FileSpreadsheet, Search, ShieldCheck, Upload } from "lucide-react";
import { displayName, exportPortableProfiles, importPortableProfiles, listPortablePeople, previewImportDuplicates } from "./db";
import type { ImportDuplicate, Person, PortableProfile } from "./types";
import "./data-management.css";

type Mode = "Import" | "Export";
const csvFields: { key: keyof Person; label: string }[] = [
  { key: "first_name", label: "first_name" }, { key: "middle_name", label: "middle_name" }, { key: "last_name", label: "last_name" }, { key: "nickname", label: "nickname" }, { key: "date_of_birth", label: "date_of_birth" },
  { key: "place_of_birth", label: "place_of_birth" }, { key: "gender", label: "gender" }, { key: "father_name", label: "father_name" }, { key: "mother_name", label: "mother_name" },
  { key: "phone_numbers", label: "phone_numbers" }, { key: "email_addresses", label: "email_addresses" }, { key: "national_id", label: "national_id" }, { key: "address", label: "address" },
  { key: "city", label: "city" }, { key: "country", label: "country" }, { key: "occupation", label: "occupation" }, { key: "education", label: "education" }, { key: "workplace", label: "workplace" },
  { key: "blood_group", label: "blood_group" }, { key: "marital_status", label: "marital_status" }, { key: "relationship_status", label: "relationship_status" }, { key: "website", label: "website" }, { key: "notes", label: "notes" },
];

function parseCsv(source: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let value = ""; let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) { if (char === '"' && source[index + 1] === '"') { value += '"'; index++; } else if (char === '"') quoted = false; else value += char; }
    else if (char === '"') quoted = true;
    else if (char === ",") { row.push(value); value = ""; }
    else if (char === "\n" || char === "\r") { if (char === "\r" && source[index + 1] === "\n") index++; row.push(value); rows.push(row); row = []; value = ""; }
    else value += char;
  }
  if (quoted) throw new Error("The CSV file ends inside a quoted value.");
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

function csvProfiles(source: string): PortableProfile[] {
  const rows = parseCsv(source); if (rows.length < 2) throw new Error("CSV needs a header row and at least one profile.");
  const headers = rows[0].map((header) => header.trim().toLocaleLowerCase().replace(/[ -]+/g, "_"));
  const allowed = new Set(csvFields.map((field) => field.key));
  return rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""] as const).filter(([header]) => allowed.has(header as keyof Person))) as PortableProfile);
}

function parseJsonProfiles(source: string): PortableProfile[] {
  const parsed: unknown = JSON.parse(source);
  const rows = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && Array.isArray((parsed as { profiles?: unknown }).profiles) ? (parsed as { profiles: unknown[] }).profiles : null;
  if (!rows) throw new Error("JSON must be a VoidManager export or an array of person records.");
  return rows.filter((row): row is PortableProfile => Boolean(row && typeof row === "object" && !Array.isArray(row))).map((row) => {
    const nested = (row as { profile?: unknown }).profile;
    return nested && typeof nested === "object" ? { ...(nested as PortableProfile), characteristics: Array.isArray((row as { characteristics?: unknown }).characteristics) ? (row as { characteristics: PortableProfile["characteristics"] }).characteristics : (row as PortableProfile).characteristics, tags: Array.isArray((row as { tags?: unknown }).tags) ? (row as { tags: PortableProfile["tags"] }).tags : (row as PortableProfile).tags } : row;
  });
}

function download(name: string, content: string, type: string) { const url = URL.createObjectURL(new Blob([content], { type })); const link = document.createElement("a"); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function csvCell(value: unknown) { const text = value == null ? "" : String(value); return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }

export default function DataManagementPage({ mode }: { mode: Mode }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [withCharacteristics, setWithCharacteristics] = useState(true);
  const [withTags, setWithTags] = useState(true);
  const [importRows, setImportRows] = useState<PortableProfile[]>([]);
  const [duplicateRows, setDuplicateRows] = useState<ImportDuplicate[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (mode !== "Export") return; void listPortablePeople(includeArchived).then((rows) => { setPeople(rows); setSelection(new Set(rows.map((row) => row.id))); }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to load profiles for export.")); }, [mode, includeArchived]);
  const visiblePeople = useMemo(() => { const term = query.trim().toLocaleLowerCase(); return people.filter((person) => !term || displayName(person).toLocaleLowerCase().includes(term) || person.email_addresses.toLocaleLowerCase().includes(term)); }, [people, query]);
  async function readImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (!file) return;
    setFileName(file.name); setImportRows([]); setDuplicateRows([]); setError(""); setNotice(""); setBusy(true);
    try {
      const text = await file.text(); const rows = file.name.toLocaleLowerCase().endsWith(".csv") ? csvProfiles(text) : parseJsonProfiles(text);
      const valid = rows.filter((row) => String(row.first_name ?? "").trim() || String(row.last_name ?? "").trim());
      if (!valid.length) throw new Error("No profiles with a first or last name were found.");
      if (valid.length > 5000) throw new Error("Import is limited to 5,000 profiles at a time.");
      setImportRows(valid); setDuplicateRows(await previewImportDuplicates(valid));
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to read this import file."); }
    finally { setBusy(false); }
  }
  async function confirmImport() {
    if (!importRows.length) return;
    if (!window.confirm(`Import ${importRows.length - duplicateRows.filter((row) => row.duplicate).length} new profiles and skip ${duplicateRows.filter((row) => row.duplicate).length} potential duplicates? Existing profiles will not be overwritten.`)) return;
    setBusy(true); setError("");
    try { const result = await importPortableProfiles(importRows); setNotice(`Imported ${result.imported} profiles; skipped ${result.skipped} potential duplicates.`); setImportRows([]); setDuplicateRows([]); setFileName(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Import was rolled back because the data could not be saved."); }
    finally { setBusy(false); }
  }
  async function exportData(format: "json" | "csv") {
    const ids = [...selection]; if (!ids.length) { setError("Select at least one profile to export."); return; }
    setBusy(true); setError("");
    try {
      if (format === "json") { const data = await exportPortableProfiles(ids, withCharacteristics, withTags); download(`voidmanager-people-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(data, null, 2), "application/json"); }
      else { const rows = people.filter((person) => selection.has(person.id)); const content = [csvFields.map((field) => field.label).join(","), ...rows.map((person) => csvFields.map((field) => csvCell(person[field.key])).join(","))].join("\r\n"); download(`voidmanager-people-${new Date().toISOString().slice(0,10)}.csv`, content, "text/csv;charset=utf-8"); }
      setNotice(`Exported ${ids.length} selected profiles.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to export selected profiles."); }
    finally { setBusy(false); }
  }
  const duplicateCount = duplicateRows.filter((row) => row.duplicate).length;

  return <div className="page-wrap data-management-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> DATA PORTABILITY / LOCAL FILES</div><h1>{mode}<span className="heading-period">.</span></h1><p className="subheading">{mode === "Import" ? "Preview incoming profiles and check likely duplicates before adding." : "Select profiles and choose the portable format to download."}</p></div><div className="data-safe-badge"><ShieldCheck size={13}/> LOCAL WORKSPACE</div></div>
    {error && <div className="data-alert">{error}</div>}{notice && <div className="data-notice"><Check size={13}/>{notice}</div>}
    {mode === "Import" ? <><section className="data-panel"><div className="data-panel-heading"><div><span className="section-kicker">01 / SELECT SOURCE</span><h2>Import people</h2><p>Supported formats: VoidManager JSON export and CSV with column headers.</p></div><label className="button button-primary import-picker"><Upload size={14}/>{busy ? "Reading…" : "Choose file"}<input type="file" accept=".json,.csv,application/json,text/csv" disabled={busy} onChange={(event) => void readImportFile(event)}/></label></div><div className="import-note"><strong>Duplicate handling</strong><span>Potential duplicates match on National ID, email, or name plus date of birth. Existing records are skipped and never overwritten.</span></div>{fileName && <div className="import-file-name"><FileJson size={14}/>{fileName}<span>{importRows.length} valid profiles · {duplicateCount} potential duplicates</span></div>}</section>
      {!!importRows.length && <section className="data-panel import-preview"><div className="data-panel-heading"><div><span className="section-kicker">02 / REVIEW BEFORE IMPORT</span><h2>Preview</h2><p>Only profiles without a likely duplicate will be added.</p></div><button className="button button-primary" disabled={busy || importRows.length === duplicateCount} onClick={() => void confirmImport()}><Check size={14}/>{busy ? "Importing…" : "Import profiles"}</button></div><div className="import-preview-table"><table><thead><tr><th>PROFILE</th><th>OCCUPATION</th><th>LOCATION</th><th>STATUS</th></tr></thead><tbody>{importRows.slice(0, 30).map((row, index) => { const duplicate = duplicateRows.find((item) => item.index === index); return <tr key={index}><td>{[row.first_name, row.middle_name, row.last_name].filter(Boolean).join(" ") || "Unnamed"}</td><td>{row.occupation || "—"}</td><td>{row.city || row.country || "—"}</td><td><span className={duplicate?.duplicate ? "import-duplicate" : "import-new"}>{duplicate?.duplicate ? `Skip · matches ${duplicate.matched_name}` : "New profile"}</span></td></tr>; })}</tbody></table>{importRows.length > 30 && <div className="import-more">Showing first 30 rows of {importRows.length} profiles.</div>}</div></section>}</> : <><section className="data-panel"><div className="data-panel-heading"><div><span className="section-kicker">01 / CHOOSE RECORDS</span><h2>Profiles to export</h2><p>Choose individual records; archived profiles are optional.</p></div></div><div className="export-controls"><label className="export-search"><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a profile…"/></label><label className="export-check"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)}/> Include archived</label><button className="text-button" onClick={() => setSelection(new Set(visiblePeople.map((person) => person.id)))}>Select visible</button><button className="text-button" onClick={() => setSelection(new Set())}>Clear selection</button><span>{selection.size} selected</span></div><div className="export-people-list">{visiblePeople.map((person) => <label key={person.id}><input type="checkbox" checked={selection.has(person.id)} onChange={(event) => setSelection((current) => { const next = new Set(current); if (event.target.checked) next.add(person.id); else next.delete(person.id); return next; })}/><span><strong>{displayName(person)}</strong><small>{person.email_addresses || person.occupation || "Profile"}</small></span></label>)}{!visiblePeople.length && <div className="export-empty">No profiles match this filter.</div>}</div></section><section className="data-panel"><div className="data-panel-heading"><div><span className="section-kicker">02 / PICK FORMAT</span><h2>Export data</h2><p>JSON can include profile characteristics and tags. CSV contains built-in profile fields.</p></div></div><div className="export-options"><label><input type="checkbox" checked={withCharacteristics} onChange={(event) => setWithCharacteristics(event.target.checked)}/> Include characteristics in JSON</label><label><input type="checkbox" checked={withTags} onChange={(event) => setWithTags(event.target.checked)}/> Include tags in JSON</label></div><div className="export-buttons"><button className="button button-secondary" disabled={busy || !selection.size} onClick={() => void exportData("csv")}><FileSpreadsheet size={14}/> Export CSV</button><button className="button button-primary" disabled={busy || !selection.size} onClick={() => void exportData("json")}><ArrowUpRight size={14}/> Export JSON</button></div></section></>}
  </div>;
}
