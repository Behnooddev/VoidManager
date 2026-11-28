import { useEffect, useMemo, useState } from "react";
import { Hash, MoreHorizontal, Plus, Search, Tag as TagIcon, Trash2, UsersRound, X } from "lucide-react";
import { deleteTag, listTags, saveTag } from "./db";
import type { TagRecord } from "./types";
import "./tags.css";

const palette = ["#c5aa50", "#8ba178", "#b8736e", "#7d9caa", "#9b87b5", "#cf986b", "#7da89b", "#b48a9a"];

export default function TagsPage() {
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState<TagRecord | null>(null);
  const [modal, setModal] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(palette[0]);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    try { setTags(await listTags()); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load tags."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return term ? tags.filter((tag) => tag.name.toLocaleLowerCase().includes(term)) : tags;
  }, [query, tags]);

  function openCreate() { setActiveTag(null); setName(""); setColor(palette[0]); setModal(true); }
  function openEdit(tag: TagRecord) { setActiveTag(tag); setName(tag.name); setColor(tag.color); setModal(true); }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await saveTag(name, color, activeTag?.id); setModal(false); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save this tag. Check that its name is unique."); }
  }
  async function remove(tag: TagRecord) {
    if (!window.confirm(`Delete the “${tag.name}” tag? It will be removed from ${tag.people_count} ${tag.people_count === 1 ? "profile" : "profiles"}.`)) return;
    try { await deleteTag(tag); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to delete this tag."); }
  }

  return <div className="page-wrap tags-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> ORGANIZE / LABELS</div><h1>Tags<span className="heading-period">.</span></h1><p className="subheading">Flexible labels for finding and connecting profiles.</p></div><button className="button button-primary" onClick={openCreate}><Plus size={16}/> Create tag</button></div>
    <div className="tags-intro"><div className="tags-intro-icon"><Hash size={18}/></div><div><strong>Tags travel with the person</strong><p>Use a tag across any number of profiles. Groups stay separate and can organize people with richer rules.</p></div><span>{tags.length} {tags.length === 1 ? "TAG" : "TAGS"}</span></div>
    {error && <div className="tag-error"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    <div className="tags-toolbar"><span>{filtered.length} {filtered.length === 1 ? "tag" : "tags"} in your workspace</span><label><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a tag…"/></label></div>
    {filtered.length ? <div className="tag-grid">{filtered.map((tag) => <article className="tag-card" key={tag.id}><div className="tag-card-top"><span className="tag-swatch" style={{ background: tag.color, boxShadow: `0 0 14px ${tag.color}44` }}/><button aria-label={`Actions for ${tag.name}`} onClick={() => openEdit(tag)}><MoreHorizontal size={17}/></button></div><h2><span style={{ color: tag.color }}>#</span>{tag.name}</h2><div className="tag-card-foot"><span><UsersRound size={13}/>{tag.people_count} {tag.people_count === 1 ? "person" : "people"}</span><div><button title="Edit tag" onClick={() => openEdit(tag)}><TagIcon size={13}/></button><button title="Delete tag" className="tag-delete" onClick={() => void remove(tag)}><Trash2 size={13}/></button></div></div></article>)}</div> : <div className="tags-empty"><div className="empty-icon"><TagIcon size={18}/></div><strong>{loading ? "Loading tags…" : query ? "No tags match that search" : "No tags created yet"}</strong><span>{query ? "Try a different name." : "Create a tag, then assign it from a person's profile."}</span>{!loading && !query && <button className="button button-secondary" onClick={openCreate}><Plus size={14}/> Create your first tag</button>}</div>}
    <p className="tag-privacy"><span/> Tags are stored locally and never sent anywhere.</p>
    {modal && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}><form className="person-modal tag-modal" onSubmit={submit}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> TAG LIBRARY</div><h2>{activeTag ? "Edit tag" : "Create a tag"}</h2><p>Choose a clear name and an accent color.</p></div><button className="icon-button" type="button" aria-label="Close" onClick={() => setModal(false)}><X size={17}/></button></div><div className="tag-form-body"><label className="form-field"><span>Tag name</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Close friends" maxLength={60} required/></label><div className="tag-color-label">COLOR</div><div className="tag-colors">{palette.map((entry) => <button type="button" key={entry} className={color === entry ? "chosen" : ""} style={{ "--tag-color": entry } as React.CSSProperties} aria-label={`Choose ${entry}`} onClick={() => setColor(entry)}/>)}</div><label className="tag-custom-color"><span>Custom color</span><input type="color" value={color} onChange={(event) => setColor(event.target.value)}/><code>{color.toUpperCase()}</code></label></div><div className="modal-bottom"><span><span className="tag-preview-dot" style={{ background: color }}/> <b style={{ color }}># {name || "tag-preview"}</b></span><div><button type="button" className="button button-secondary" onClick={() => setModal(false)}>Cancel</button><button className="button button-primary"><Plus size={14}/>{activeTag ? "Save tag" : "Create tag"}</button></div></div></form></div>}
  </div>;
}
