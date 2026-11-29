import { useEffect, useMemo, useState } from "react";
import { Activity as ActivityIcon, Archive, Clock3, FileClock, FileText, FolderKanban, Hash, Search, ShieldCheck, UsersRound } from "lucide-react";
import { listActivity } from "./db";
import type { Activity } from "./types";
import "./activity.css";

const filters = ["all", "person", "group", "tag", "file", "source", "relationship", "search", "social_profile"];
const labels: Record<string,string> = { all: "All activity", person: "Profiles", group: "Groups", tag: "Tags", file: "Files", source: "Sources", relationship: "Relationships", search: "Searches", social_profile: "Social data" };
function timeLabel(value: string) { return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(`${value.replace(" ", "T")}Z`)); }
function iconFor(type: string) { if (type === "group") return FolderKanban; if (type === "tag") return Hash; if (type === "file") return FileText; if (type === "source") return ShieldCheck; if (type === "relationship") return UsersRound; if (type === "search") return Search; if (type === "social_profile") return Archive; return ActivityIcon; }

export default function ActivityPage() {
  const [items, setItems] = useState<Activity[]>([]);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true; setLoading(true);
    void listActivity(filter, query).then((rows) => { if (active) { setItems(rows); setError(""); } }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Unable to load activity."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter, query]);
  const grouped = useMemo(() => items.reduce<Record<string, Activity[]>>((result, item) => { (result[item.created_at.slice(0, 10)] ??= []).push(item); return result; }, {}), [items]);
  return <div className="page-wrap activity-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> LOCAL AUDIT TRAIL</div><h1>Activity<span className="heading-period">.</span></h1><p className="subheading">Browse changes recorded in this workspace.</p></div><div className="activity-local-pill"><span/> STORED LOCALLY</div></div>
    <div className="activity-controls"><label><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search activity descriptions…"/></label><select value={filter} onChange={(event) => setFilter(event.target.value)}>{filters.map((item) => <option value={item} key={item}>{labels[item]}</option>)}</select><span><FileClock size={13}/> Latest 250 records</span></div>
    {error && <div className="activity-error">{error}</div>}
    {Object.entries(grouped).map(([day, records]) => <section className="activity-day" key={day}><div className="activity-day-heading"><span>{new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date(`${day}T00:00:00`))}</span><em>{records.length}</em></div><div className="activity-timeline">{records.map((item) => { const Icon = iconFor(item.entity_type); return <article className="activity-entry" key={item.id}><div className="activity-entry-icon"><Icon size={14}/></div><div className="activity-entry-copy"><strong>{item.description}</strong><span>{labels[item.entity_type] ?? item.entity_type} · {item.action.replace(/[._]/g, " ")}</span></div><time><Clock3 size={11}/>{timeLabel(item.created_at)}</time></article>; })}</div></section>)}
    {!items.length && <div className="activity-blank"><div className="empty-icon"><ActivityIcon size={18}/></div><strong>{loading ? "Loading activity…" : "No activity found"}</strong><span>{query ? "Try another description or filter." : "Profile and workspace changes will be recorded here."}</span></div>}
  </div>;
}
