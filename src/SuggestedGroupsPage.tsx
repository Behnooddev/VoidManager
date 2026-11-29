import { useEffect, useMemo, useState } from "react";
import { Check, Lightbulb, Plus, Search, Sparkles, UsersRound } from "lucide-react";
import { createGroupFromSuggestion, listSuggestedGroups } from "./db";
import type { GroupSuggestion } from "./types";
import "./suggestions.css";

function initials(first: string, last: string) { return `${first[0] ?? ""}${last[0] ?? first[1] ?? ""}`.toUpperCase() || "?"; }
function label(person: GroupSuggestion["people"][number]) { return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(" ") || "Untitled profile"; }

export default function SuggestedGroupsPage() {
  const [suggestions, setSuggestions] = useState<GroupSuggestion[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function refresh() { setLoading(true); try { setSuggestions(await listSuggestedGroups()); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Unable to build local suggestions."); } finally { setLoading(false); } }
  useEffect(() => { void refresh(); }, []);
  const visible = useMemo(() => { const term = query.trim().toLocaleLowerCase(); return suggestions.filter((item) => !term || `${item.name} ${item.reason} ${item.people.map(label).join(" ")}`.toLocaleLowerCase().includes(term)); }, [query, suggestions]);
  async function create(item: GroupSuggestion) {
    if (!window.confirm(`Create the manual group “${item.name}” with ${item.people.length} people? This will add the group and its listed members.`)) return;
    setWorking(item.id); setError("");
    try { await createGroupFromSuggestion(item); setNotice(`Created “${item.name}” as a manual group.`); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to create this group."); }
    finally { setWorking(""); }
  }
  return <div className="page-wrap suggestions-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> LOCAL PATTERNS / REVIEW FIRST</div><h1>Suggested groups<span className="heading-period">.</span></h1><p className="subheading">Explore explainable patterns already present in your profiles.</p></div><div className="suggestion-local-pill"><Sparkles size={13}/> ON-DEVICE ANALYSIS</div></div>
    <div className="suggestion-explainer"><div><Lightbulb size={17}/></div><span><strong>Suggestions do not change your groups.</strong><small>Each card explains which local fields produced it. Review the people, then explicitly create a manual group if it is useful.</small></span><button onClick={() => void refresh()}>Refresh suggestions</button></div>
    {error && <div className="suggestion-alert">{error}</div>}{notice && <div className="suggestion-notice"><Check size={13}/>{notice}</div>}
    <div className="suggestions-toolbar"><span>{visible.length} {visible.length === 1 ? "suggestion" : "suggestions"}</span><label><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter suggestions…"/></label></div>
    {visible.length ? <div className="suggestions-grid">{visible.map((item) => <article className="suggestion-card" key={item.id}><div className="suggestion-card-top"><span className="suggestion-kind">{item.category.toUpperCase()}</span><span className="suggestion-count"><UsersRound size={12}/>{item.people.length}</span></div><h2>{item.name}</h2><p>{item.reason}</p><div className="suggestion-people">{item.people.slice(0, 5).map((person, index) => <span className={`person-avatar avatar-${index % 5}`} key={person.id}>{initials(person.first_name, person.last_name)}</span>)}{item.people.length > 5 && <span className="suggestion-more">+{item.people.length - 5}</span>}<span>{item.people.slice(0, 3).map(label).join(", ")}{item.people.length > 3 ? ` and ${item.people.length - 3} more` : ""}</span></div><details className="suggestion-members"><summary>Review all {item.people.length} profiles</summary><ul>{item.people.map((person) => <li key={person.id}>{label(person)}<small>{person.occupation || person.city || "Profile"}</small></li>)}</ul></details><button className="button button-secondary suggestion-create" disabled={working === item.id} onClick={() => void create(item)}><Plus size={13}/>{working === item.id ? "Creating…" : "Create manual group"}</button></article>)}</div> : <div className="suggestions-empty"><div className="empty-icon"><Lightbulb size={18}/></div><strong>{loading ? "Looking for shared patterns…" : query ? "No suggestions match" : "No group suggestions yet"}</strong><span>{loading ? "Only local profile data is checked." : query ? "Try another search." : "Add more profiles, tags, or characteristics to uncover useful groups."}</span></div>}
  </div>;
}
