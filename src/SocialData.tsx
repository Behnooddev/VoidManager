import { useEffect, useState } from "react";
import { Link2, MoreHorizontal, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { deleteSocialProfile, listProfileSources, listSocialProfiles, saveSocialProfile } from "./db";
import type { Person, ProfileSource, SocialProfile } from "./types";
import "./social.css";

type Draft = Pick<SocialProfile, "platform" | "username" | "profile_url" | "display_name" | "associated_email" | "source_id" | "notes">;
const emptyDraft = (): Draft => ({ platform: "", username: "", profile_url: "", display_name: "", associated_email: "", source_id: null, notes: "" });
const platformOptions = ["Instagram", "LinkedIn", "Facebook", "X", "YouTube", "TikTok", "GitHub", "Telegram", "WhatsApp", "Other"];

export default function SocialData({ person }: { person: Person }) {
  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [sources, setSources] = useState<ProfileSource[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<SocialProfile | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [platformInput, setPlatformInput] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try { const [rows, sourceRows] = await Promise.all([listSocialProfiles(person.id), listProfileSources(person.id)]); setProfiles(rows); setSources(sourceRows); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load social records."); }
  }
  useEffect(() => { void refresh(); }, [person.id]);
  function openForm(profile?: SocialProfile) { const isBuiltIn = profile ? platformOptions.slice(0, -1).includes(profile.platform) : true; setEditing(profile ?? null); setDraft(profile ? { platform: isBuiltIn ? profile.platform : "Other", username: profile.username, profile_url: profile.profile_url, display_name: profile.display_name, associated_email: profile.associated_email, source_id: profile.source_id, notes: profile.notes } : emptyDraft()); setPlatformInput(profile && !isBuiltIn ? profile.platform : ""); setModal(true); setError(""); }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try { const platform = draft.platform === "Other" ? platformInput.trim() : draft.platform; if (!platform) throw new Error("Enter the platform name."); await saveSocialProfile(person.id, { ...draft, platform }, editing?.id); setModal(false); await refresh(); setNotice(editing ? "Social profile updated." : "Social profile added."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save this social profile."); }
    finally { setBusy(false); }
  }
  async function remove(profile: SocialProfile) {
    if (!window.confirm(`Remove the ${profile.platform} record from this profile?`)) return;
    try { await deleteSocialProfile(profile); await refresh(); setNotice("Social profile removed."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to remove this social profile."); }
  }

  return <div className="social-page"><section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">PROFILE LINKS / USER-PROVIDED DATA</span><h2>Social data</h2><p>Record links and handles you know or are authorized to document. No discovery is performed.</p></div><button className="button button-primary" onClick={() => openForm()}><Plus size={14}/> Add social profile</button></div>
    {error && <div className="social-message social-error">{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={13}/></button></div>}{notice && <div className="social-message">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={13}/></button></div>}
    <div className="social-privacy-note"><ShieldCheck size={15}/><span><strong>Manual records only</strong><small>VoidManager does not search for accounts, enumerate usernames, or connect to social platforms.</small></span></div>
    {profiles.length ? <div className="social-list">{profiles.map((profile) => <article className="social-card" key={profile.id}><div className="social-platform-mark">{profile.platform.slice(0, 2).toUpperCase()}</div><div className="social-copy"><div><strong>{profile.platform}</strong>{profile.display_name && <span>{profile.display_name}</span>}</div><p>{profile.username ? `@${profile.username}` : "Username not recorded"}{profile.associated_email ? ` · ${profile.associated_email}` : ""}</p>{profile.notes && <small>{profile.notes}</small>}{profile.source_id && <small className="social-source">Source: {sources.find((source) => source.id === profile.source_id)?.source_name ?? "Source record"}</small>}</div><div className="social-actions">{profile.profile_url && <a className="button button-secondary" href={profile.profile_url} target="_blank" rel="noreferrer"><Link2 size={13}/> Open link</a>}<button className="icon-button" onClick={() => openForm(profile)} aria-label={`Edit ${profile.platform}`}><MoreHorizontal size={16}/></button><button className="icon-button social-delete" onClick={() => void remove(profile)} aria-label={`Remove ${profile.platform}`}><Trash2 size={14}/></button></div></article>)}</div> : <div className="social-empty"><div className="empty-icon"><Link2 size={18}/></div><strong>No social records</strong><span>Save a platform and link that was explicitly provided or lawfully obtained.</span></div>}
  </section>
  {modal && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}><form className="person-modal social-modal" onSubmit={(event) => void submit(event)}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> SOCIAL DATA / MANUAL RECORD</div><h2>{editing ? "Edit social profile" : "Add social profile"}</h2><p>Enter information you already have; this does not contact the platform.</p></div><button className="icon-button" type="button" onClick={() => setModal(false)} aria-label="Close"><X size={16}/></button></div><div className="form-grid"><label className="form-field"><span>Platform</span><select value={draft.platform} onChange={(event) => setDraft({ ...draft, platform: event.target.value })} required><option value="">Choose…</option>{platformOptions.map((platform) => <option key={platform}>{platform}</option>)}</select></label>{draft.platform === "Other" && <label className="form-field"><span>Platform name</span><input autoFocus maxLength={60} required value={platformInput} onChange={(event) => setPlatformInput(event.target.value)}/></label>}<label className="form-field"><span>Username</span><input maxLength={120} value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })}/></label><label className="form-field"><span>Display name</span><input maxLength={120} value={draft.display_name} onChange={(event) => setDraft({ ...draft, display_name: event.target.value })}/></label><label className="form-field form-wide"><span>Profile URL</span><input type="url" maxLength={500} value={draft.profile_url} onChange={(event) => setDraft({ ...draft, profile_url: event.target.value })} placeholder="https://…"/></label><label className="form-field"><span>Associated email</span><input type="email" maxLength={254} value={draft.associated_email} onChange={(event) => setDraft({ ...draft, associated_email: event.target.value })}/></label><label className="form-field"><span>Source record</span><select value={draft.source_id ?? ""} onChange={(event) => setDraft({ ...draft, source_id: event.target.value || null })}><option value="">None documented</option>{sources.map((source) => <option key={source.id} value={source.id}>{source.source_name}</option>)}</select></label><label className="form-field form-wide"><span>Notes</span><textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} maxLength={2000}/></label></div><div className="modal-bottom"><span><ShieldCheck size={14}/> No external lookup performed</span><div><button className="button button-secondary" type="button" onClick={() => setModal(false)}>Cancel</button><button className="button button-primary" disabled={busy}><Plus size={14}/>{busy ? "Saving…" : "Save record"}</button></div></div></form></div>}
  </div>;
}
