import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, FileText, Link2, Pencil, Plus, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { addManagedFile, deleteProfileSource, listManagedFiles, listProfileSources, removeManagedFile, saveProfileSource, updateManagedFileDescription } from "./db";
import type { ManagedFile, Person, ProfileSource } from "./types";
import "./documents.css";

const fields = [
  ["profile", "Whole profile"], ["first_name", "First name"], ["middle_name", "Middle name"], ["last_name", "Last name"], ["nickname", "Nickname"],
  ["date_of_birth", "Date of birth"], ["place_of_birth", "Place of birth"], ["phone_numbers", "Phone numbers"], ["email_addresses", "Email addresses"],
  ["address", "Address"], ["city", "City"], ["country", "Country"], ["occupation", "Occupation"], ["education", "Education"], ["workplace", "Workplace"],
  ["characteristics", "Characteristics"], ["relationships", "Relationships"], ["groups_tags", "Groups & tags"],
];
type DocumentTab = "Files & Documents" | "Sources & Evidence";
type SourceDraft = Pick<ProfileSource, "field_key" | "source_name" | "source_type" | "description" | "collected_date" | "notes">;
const blankSource = (): SourceDraft => ({ field_key: "profile", source_name: "", source_type: "Other", description: "", collected_date: new Date().toISOString().slice(0, 10), notes: "" });
const sizeLabel = (size: number) => size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;

export default function ProfileDocuments({ person, tab }: { person: Person; tab: DocumentTab }) {
  const [files, setFiles] = useState<ManagedFile[]>([]);
  const [sources, setSources] = useState<ProfileSource[]>([]);
  const [fieldKey, setFieldKey] = useState("profile");
  const [sourceId, setSourceId] = useState("");
  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [sourceDraft, setSourceDraft] = useState<SourceDraft>(blankSource);
  const [editingSource, setEditingSource] = useState<ProfileSource | null>(null);
  const [sourceModal, setSourceModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<{ url: string; name: string; type: string } | null>(null);

  async function refresh() {
    try {
      const [nextFiles, nextSources] = await Promise.all([listManagedFiles(person.id), listProfileSources(person.id)]);
      setFiles(nextFiles); setSources(nextSources);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load profile files and sources."); }
  }
  useEffect(() => { void refresh(); }, [person.id]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview?.url]);

  async function uploadFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = "";
    if (!selected.length) return;
    setBusy(true); setError(""); let added = 0;
    try {
      for (const file of selected) {
        if (file.size > 25 * 1024 * 1024) { throw new Error(`${file.name} is larger than the 25 MB per-file limit.`); }
        const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) : "bin";
        const storageName = `${crypto.randomUUID()}.${extension || "bin"}`;
        await invoke("store_managed_file", { storageName, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) });
        try {
          await addManagedFile({ id: crypto.randomUUID(), person_id: person.id, source_id: tab === "Sources & Evidence" ? sourceId || null : null, field_key: fieldKey, storage_name: storageName, original_name: file.name, media_type: file.type || "application/octet-stream", file_size: file.size, description: "" });
        } catch (e) { await invoke("delete_managed_file", { storageName }); throw e; }
        added++;
      }
      setNotice(`${added} ${added === 1 ? "file" : "files"} stored in VoidManager.`); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to store the selected file."); await refresh(); }
    finally { setBusy(false); }
  }

  async function openFile(file: ManagedFile) {
    try {
      const bytes = await invoke<number[]>("read_managed_file", { storageName: file.storage_name });
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: file.media_type }));
      setPreview((current) => { if (current) URL.revokeObjectURL(current.url); return { url, name: file.original_name, type: file.media_type }; });
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to read the managed file."); }
  }

  async function deleteFile(file: ManagedFile) {
    if (!window.confirm(`Remove “${file.original_name}” from this profile and managed storage?`)) return;
    setError("");
    try { await invoke("delete_managed_file", { storageName: file.storage_name }); await removeManagedFile(file); await refresh(); setNotice("File removed from this device."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to remove the file."); }
  }

  async function saveDescription(file: ManagedFile) {
    if (description === file.description) { setEditingFile(null); return; }
    try { await updateManagedFileDescription(file, description); setEditingFile(null); await refresh(); setNotice("File description saved."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save the file description."); }
  }

  function openSource(source?: ProfileSource) {
    setEditingSource(source ?? null);
    setSourceDraft(source ? { field_key: source.field_key, source_name: source.source_name, source_type: source.source_type, description: source.description, collected_date: source.collected_date ?? "", notes: source.notes } : blankSource());
    setSourceModal(true); setError("");
  }

  async function submitSource(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try { await saveProfileSource(person.id, sourceDraft, editingSource?.id); setSourceModal(false); await refresh(); setNotice(editingSource ? "Source updated." : "Source added."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save the source."); }
    finally { setBusy(false); }
  }

  async function removeSource(source: ProfileSource) {
    if (!window.confirm(`Delete source “${source.source_name}”? Linked files stay attached to the profile.`)) return;
    try { await deleteProfileSource(source); await refresh(); setNotice("Source deleted."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to delete the source."); }
  }

  return <div className="profile-documents">
    {error && <div className="documents-alert" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={13}/></button></div>}
    {notice && <div className="documents-notice"><ShieldCheck size={14}/>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={13}/></button></div>}
    {tab === "Files & Documents" ? <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">LOCAL STORAGE / ATTACHMENTS</span><h2>Files &amp; Documents</h2><p>Files are copied into VoidManager’s managed local storage. Each file is limited to 25 MB.</p></div><label className={`button button-primary document-upload${busy ? " is-busy" : ""}`}><Upload size={14}/>{busy ? "Saving…" : "Add files"}<input type="file" multiple disabled={busy} onChange={(event) => void uploadFiles(event)}/></label></div>
      <div className="document-attach-controls"><label><span>ASSOCIATE WITH</span><select value={fieldKey} onChange={(event) => setFieldKey(event.target.value)}>{fields.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><span>Attachments are copied into local app data and do not depend on the original file path.</span></div>
      {files.length ? <div className="managed-file-list">{files.map((file) => <article className="managed-file-card" key={file.id}><div className="managed-file-icon"><FileText size={17}/></div><div className="managed-file-main"><div className="managed-file-title"><strong>{file.original_name}</strong><span>{sizeLabel(file.file_size)} · {file.media_type}</span></div>{editingFile === file.id ? <div className="file-description-edit"><input autoFocus value={description} onChange={(event) => setDescription(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveDescription(file); } if (event.key === "Escape") setEditingFile(null); }} placeholder="Add a description"/><button onClick={() => void saveDescription(file)}>Save</button><button onClick={() => setEditingFile(null)}>Cancel</button></div> : <p>{file.description || "No description"}<button title="Edit description" onClick={() => { setEditingFile(file.id); setDescription(file.description); }}><Pencil size={12}/></button></p>}<small>{fields.find(([key]) => key === file.field_key)?.[1] ?? file.field_key}{file.source_id ? ` · ${sources.find((item) => item.id === file.source_id)?.source_name ?? "Linked source"}` : ""}</small></div><div className="managed-file-actions"><button className="button button-secondary" onClick={() => void openFile(file)}><Download size={13}/> Preview / open</button><button className="icon-button" aria-label={`Remove ${file.original_name}`} onClick={() => void deleteFile(file)}><Trash2 size={14}/></button></div></article>)}</div> : <div className="documents-empty"><div className="empty-icon"><FileText size={18}/></div><strong>No files attached</strong><span>Images, PDFs, and other documents you add will be copied into managed local storage.</span></div>}
    </section> : <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">PROVENANCE / FIELD RECORDS</span><h2>Sources &amp; Evidence</h2><p>Document where information came from. A source is a record, not a verification claim.</p></div><button className="button button-primary" onClick={() => openSource()}><Plus size={14}/> Add source</button></div>
      <div className="source-integrity-note"><ShieldCheck size={15}/><span><strong>Sources describe provenance only.</strong><small>VoidManager does not independently verify user-entered values or source claims.</small></span></div>
      {sources.length ? <div className="profile-source-list">{sources.map((source) => <article className="profile-source-card" key={source.id}><div className="managed-file-icon source-icon"><Link2 size={16}/></div><div className="managed-file-main"><div className="managed-file-title"><strong>{source.source_name}</strong><span>{source.source_type} · {source.collected_date || "Date not recorded"}</span></div><p>{source.description || "No description"}</p><small>{fields.find(([key]) => key === source.field_key)?.[1] ?? source.field_key} · {source.evidence_count} linked {source.evidence_count === 1 ? "file" : "files"}</small>{source.notes && <small className="source-notes">{source.notes}</small>}</div><div className="managed-file-actions"><button className="icon-button" title="Edit source" onClick={() => openSource(source)}><Pencil size={14}/></button><button className="icon-button" title="Delete source" onClick={() => void removeSource(source)}><Trash2 size={14}/></button></div></article>)}</div> : <div className="documents-empty"><div className="empty-icon"><Link2 size={18}/></div><strong>No sources documented</strong><span>Add a source to record where a profile value or detail came from.</span></div>}
      <div className="source-evidence-attach"><div><strong>Attach evidence to a source</strong><span>Evidence files are copied into managed storage and linked to the selected source.</span></div><label className="source-evidence-picker"><select value={sourceId} onChange={(event) => { setSourceId(event.target.value); const selected = sources.find((source) => source.id === event.target.value); if (selected) setFieldKey(selected.field_key); }}><option value="">Select a source…</option>{sources.map((source) => <option key={source.id} value={source.id}>{source.source_name}</option>)}</select><label className="button button-secondary"><Upload size={13}/>{busy ? "Saving…" : "Attach evidence"}<input type="file" multiple disabled={busy || !sourceId} onChange={(event) => void uploadFiles(event)}/></label></label></div>
    </section>}

    {sourceModal && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setSourceModal(false); }}><form className="person-modal source-modal" onSubmit={(event) => void submitSource(event)}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> FIELD PROVENANCE</div><h2>{editingSource ? "Edit source" : "Add source"}</h2><p>Keep the source record separate from the information it describes.</p></div><button className="icon-button" type="button" aria-label="Close" onClick={() => setSourceModal(false)}><X size={16}/></button></div><div className="form-grid"><label className="form-field form-wide"><span>Source name</span><input autoFocus maxLength={160} required value={sourceDraft.source_name} onChange={(event) => setSourceDraft({ ...sourceDraft, source_name: event.target.value })} placeholder="e.g. Interview with the profile owner"/></label><label className="form-field"><span>Source type</span><select value={sourceDraft.source_type} onChange={(event) => setSourceDraft({ ...sourceDraft, source_type: event.target.value })}>{["Interview", "Document", "Website", "Public record", "Personal communication", "Other"].map((type) => <option key={type}>{type}</option>)}</select></label><label className="form-field"><span>Related field</span><select value={sourceDraft.field_key} onChange={(event) => setSourceDraft({ ...sourceDraft, field_key: event.target.value })}>{fields.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="form-field"><span>Date collected</span><input type="date" value={sourceDraft.collected_date ?? ""} onChange={(event) => setSourceDraft({ ...sourceDraft, collected_date: event.target.value })}/></label><label className="form-field form-wide"><span>Source description</span><textarea value={sourceDraft.description} onChange={(event) => setSourceDraft({ ...sourceDraft, description: event.target.value })} maxLength={2000} placeholder="What does this source refer to?"/></label><label className="form-field form-wide"><span>Additional notes</span><textarea value={sourceDraft.notes} onChange={(event) => setSourceDraft({ ...sourceDraft, notes: event.target.value })} maxLength={2000} placeholder="Context, limits, or follow-up notes"/></label></div><div className="modal-bottom"><span><ShieldCheck size={14}/> Source details stay on this device</span><div><button type="button" className="button button-secondary" onClick={() => setSourceModal(false)}>Cancel</button><button className="button button-primary" disabled={busy}><Plus size={14}/>{busy ? "Saving…" : "Save source"}</button></div></div></form></div>}
    {preview && <div className="document-preview-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) { URL.revokeObjectURL(preview.url); setPreview(null); } }}><div className="document-preview"><div><strong>{preview.name}</strong><button className="icon-button" onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null); }} aria-label="Close preview"><X size={16}/></button></div>{preview.type.startsWith("image/") ? <img src={preview.url} alt={preview.name}/> : preview.type === "application/pdf" || preview.type.startsWith("text/") ? <iframe src={preview.url} title={preview.name}/> : <div className="preview-unavailable"><FileText size={28}/><span>Preview is not available for this file type.</span><a href={preview.url} download={preview.name}>Download file</a></div>}</div></div>}
  </div>;
}
