import { useEffect, useMemo, useState } from "react";
import { Bookmark, Clock3, Command, Search, SlidersHorizontal, Trash2, UserRound, UsersRound, X } from "lucide-react";
import { addSearchHistory, deleteSavedSearch, listSavedSearches, listSearchHistory, searchPeople, saveSearch } from "./db";
import type { Person, SavedSearch, SearchHistory, SearchMatchMode, SearchScope } from "./types";
import { displayName } from "./db";
import "./search.css";

const scopeLabels: Record<SearchScope, string> = { all: "Everything", personal: "Personal data", characteristics: "Characteristics", custom_fields: "Custom fields", relationships: "Relationships", groups_tags: "Groups & tags", files_sources: "Files & sources", social: "Social data" };
function dateLabel(value: string | null) { return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${value}T00:00:00`)) : "Not added"; }
function initials(person: Person) { return `${person.first_name[0] ?? ""}${person.last_name[0] ?? person.first_name[1] ?? ""}`.toUpperCase() || "?"; }

export default function SearchPage({ onOpen }: { onOpen: (person: Person) => void }) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [mode, setMode] = useState<SearchMatchMode>("partial");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [results, setResults] = useState<Person[]>([]);
  const [history, setHistory] = useState<SearchHistory[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [saveName, setSaveName] = useState("");
  const [saveForm, setSaveForm] = useState(false);

  async function refreshLists() {
    try { const [recent, saved] = await Promise.all([listSearchHistory(), listSavedSearches()]); setHistory(recent); setSavedSearches(saved); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load saved searches."); }
  }
  useEffect(() => { void refreshLists(); }, []);

  async function runSearch(nextQuery = query, nextMode = mode, nextScope = scope, nextArchived = includeArchived) {
    const term = nextQuery.trim();
    if (!term) { setResults([]); setSearched(false); return; }
    setQuery(term); setMode(nextMode); setScope(nextScope); setLoading(true); setError(""); setSearched(true);
    try {
      const rows = await searchPeople(term, nextMode, nextScope, nextArchived);
      setResults(rows); await addSearchHistory(term, nextMode, nextScope); await refreshLists();
    } catch (e) { setError(e instanceof Error ? e.message : "Search could not be completed."); }
    finally { setLoading(false); }
  }
  function useSearch(item: Pick<SavedSearch, "query" | "match_mode" | "scope"> | SearchHistory) { void runSearch(item.query, item.match_mode, item.scope); }
  async function storeSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await saveSearch(saveName, query, mode, scope); setSaveName(""); setSaveForm(false); setError(""); await refreshLists(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save this search. Use a unique name."); }
  }
  async function removeSaved(item: SavedSearch) {
    if (!window.confirm(`Delete the saved search “${item.name}”?`)) return;
    try { await deleteSavedSearch(item); await refreshLists(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not delete the saved search."); }
  }

  const activeFilters = useMemo(() => [mode === "exact" ? "Exact phrase" : "Partial match", scopeLabels[scope], includeArchived ? "Includes archived" : "Active profiles"], [mode, scope, includeArchived]);

  return <div className="page-wrap search-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> LOCAL INDEX / QUERY</div><h1>Search<span className="heading-period">.</span></h1><p className="subheading">Search across profiles and the information connected to them.</p></div><div className="search-local-badge"><span/> INDEXED LOCALLY</div></div>
    <form className="advanced-search-box" onSubmit={(event) => { event.preventDefault(); void runSearch(); }}><div className="search-input-line"><Search size={19}/><input id="global-search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Names, email, occupation, tags, characteristics…"/><kbd><Command size={11}/> ↵</kbd></div><div className="search-controls"><label><span>SEARCH IN</span><select value={scope} onChange={(event) => setScope(event.target.value as SearchScope)}>{Object.entries(scopeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><div className="search-mode"><span>MATCH</span><button type="button" className={mode === "partial" ? "chosen" : ""} onClick={() => setMode("partial")}>Partial</button><button type="button" className={mode === "exact" ? "chosen" : ""} onClick={() => setMode("exact")}>Exact</button></div><label className="archived-toggle"><input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)}/> Include archived</label><button className="button button-primary" disabled={!query.trim() || loading}><Search size={14}/>{loading ? "Searching…" : "Search"}</button></div></form>
    {error && <div className="search-error">{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    <div className="search-layout"><section className="search-results"><div className="search-results-heading"><div><h2>{searched ? "Results" : "Search results"}</h2><p>{searched ? `${results.length} ${results.length === 1 ? "profile" : "profiles"} · ${activeFilters.join(" · ")}` : "Run a search to explore your local profiles."}</p></div>{searched && query && <button className="search-save-link" onClick={() => setSaveForm((open) => !open)}><Bookmark size={13}/>{saveForm ? "Cancel save" : "Save search"}</button>}</div>
      {saveForm && <form className="save-search-form" onSubmit={storeSearch}><input value={saveName} onChange={(event) => setSaveName(event.target.value)} placeholder="Name this search" maxLength={60} required/><button className="button button-secondary">Save</button></form>}
      {loading ? <div className="search-empty"><div className="search-loading-bars"><i/><i/><i/></div><strong>Searching your local database…</strong></div> : results.length ? <div className="search-result-list">{results.map((person,index) => <button className="search-result-row" key={person.id} onClick={() => onOpen(person)}><span className={`person-avatar avatar-${index%5}`}>{initials(person)}</span><span className="search-result-main"><strong>{displayName(person)}</strong><small>{[person.nickname && `“${person.nickname}”`,person.occupation,person.city].filter(Boolean).join(" · ") || "Personal profile"}</small></span><span className="search-result-detail"><span>{person.favorite ? "Favorite" : person.archived_at ? "Archived" : "Profile"}</span><small>Updated {dateLabel(person.updated_at.slice(0,10))}</small></span><UserRound size={14}/></button>)}</div> : <div className="search-empty"><div className="empty-icon">{searched ? <Search size={18}/> : <SlidersHorizontal size={18}/>}</div><strong>{searched ? "No profiles found" : "Search your local knowledge base"}</strong><span>{searched ? "Try a broader term, another field group, or include archived profiles." : "The search stays on this device and checks the categories you select."}</span></div>}
    </section><aside className="search-side"><div className="search-side-panel"><div className="search-side-heading"><Clock3 size={14}/><span>Recent searches</span></div>{history.length ? history.slice(0,6).map((item) => <button className="search-history-row" key={item.id} onClick={() => useSearch(item)}><span><strong>{item.query}</strong><small>{scopeLabels[item.scope]} · {item.match_mode}</small></span><Search size={13}/></button>) : <div className="search-side-empty">Searches appear here for quick reuse.</div>}</div><div className="search-side-panel"><div className="search-side-heading"><Bookmark size={14}/><span>Saved searches</span><em>{savedSearches.length}</em></div>{savedSearches.length ? savedSearches.map((item) => <div className="saved-search-row" key={item.id}><button onClick={() => useSearch(item)}><strong>{item.name}</strong><small>{item.query} · {scopeLabels[item.scope]}</small></button><button className="delete-saved-search" aria-label={`Delete ${item.name}`} onClick={() => void removeSaved(item)}><Trash2 size={12}/></button></div>) : <div className="search-side-empty">Save useful queries from your results.</div>}</div><div className="search-scope-note"><UsersRound size={15}/><span><strong>Search where the context lives</strong><small>Custom fields, characteristics, relationships, groups, and tags are included in the all-fields search.</small></span></div></aside></div>
  </div>;
}
