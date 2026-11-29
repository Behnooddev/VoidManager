import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ArrowDownToLine, ArrowUpRight, Bookmark, BriefcaseBusiness, ChevronDown, ChevronLeft, ChevronRight, Clock3, Command, ContactRound, FileClock, FileText, FolderKanban, Gauge, Globe2, Hash, LayoutGrid, LockKeyhole, MoreHorizontal, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Tag, Trash2, UsersRound, X } from "lucide-react";
import { displayName, getDashboardData, isDesktop, listPeople, movePerson, permanentlyDelete, savePerson, setFavorite } from "./db";
import type { Activity, Person, PersonDraft } from "./types";
import PersonProfile from "./PersonProfile";
import TagsPage from "./TagsPage";
import GroupsPage from "./GroupsPage";
import SearchPage from "./SearchPage";
import ActivityPage from "./ActivityPage";
import SuggestedGroupsPage from "./SuggestedGroupsPage";
import DataManagementPage from "./DataManagementPage";
import SettingsPage from "./SettingsPage";
import FilesPage from "./FilesPage";

type Page = "Dashboard" | "All People" | "Recently Added" | "Recently Updated" | "Favorites" | "Archived" | "Trash" | "All Groups" | "Manual Groups" | "Smart Groups" | "Suggested Groups" | "Tags" | "Files & Documents" | "Search" | "Activity" | "Import" | "Export" | "Backup Management" | "Settings";

const blankDraft: PersonDraft = { first_name: "", middle_name: "", last_name: "", nickname: "", date_of_birth: "", occupation: "", city: "", notes: "" };
const iconFor: Record<string, typeof Gauge> = { Dashboard: Gauge, "All People": ContactRound, "Recently Added": Clock3, "Recently Updated": FileClock, Favorites: Bookmark, Archived: Archive, Trash: Trash2, "All Groups": FolderKanban, "Manual Groups": FolderKanban, "Smart Groups": Sparkles, "Suggested Groups": Sparkles, Tags: Tag, "Files & Documents": FileText, Search, Activity: FileClock, Import: ArrowDownToLine, Export: ArrowUpRight, "Backup Management": ShieldCheck, Settings: Settings2 };

function initials(person: Person) { return `${person.first_name[0] ?? ""}${person.last_name[0] ?? person.first_name[1] ?? ""}`.toUpperCase() || "?"; }
function dateLabel(date: string | null) { if (!date) return "Not set"; return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${date}T00:00:00`)); }
function timeLabel(date: string) { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(date.replace(" ", "T") + "Z")); }
const todayLabel = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase();

export default function App() {
  const [page, setPage] = useState<Page>(() => { const saved = localStorage.getItem("voidmanager.startPage"); return ["Dashboard", "All People", "Recently Added", "Favorites"].includes(saved ?? "") ? saved as Page : "Dashboard"; });
  const [confirmDeletes, setConfirmDeletes] = useState(() => localStorage.getItem("voidmanager.confirmDeletes") !== "false");
  const [showWelcome, setShowWelcome] = useState(() => localStorage.getItem("voidmanager.dashboard.welcome") !== "false");
  const [showCompletion, setShowCompletion] = useState(() => localStorage.getItem("voidmanager.dashboard.completion") !== "false");
  const [people, setPeople] = useState<Person[]>([]);
  const [stats, setStats] = useState({ people: 0, groups: 0, smartGroups: 0, tags: 0, files: 0, storageBytes: 0, completion: 0, activities: [] as Activity[] });
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<PersonDraft>(blankDraft);
  const [busy, setBusy] = useState(true);

  const refresh = useCallback(async () => {
    setBusy(true);
    if (!isDesktop) { setError("The local SQLite workspace runs inside the VoidManager Windows desktop app."); setBusy(false); return; }
    try {
      const scope = page === "Archived" ? "archived" : page === "Trash" ? "trash" : page === "Favorites" ? "favorites" : page === "Recently Added" ? "recently-added" : page === "Recently Updated" ? "recently-updated" : "active";
      const [rows, dashboard] = await Promise.all([listPeople(scope), getDashboardData()]);
      setPeople(rows); setStats(dashboard); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to open the local database."); }
    finally { setBusy(false); }
  }, [page]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 2800); return () => window.clearTimeout(timer); }, [notice]);

  function navigate(nextPage: Page) { setSelectedPerson(null); setPage(nextPage); }

  const filteredPeople = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return people;
    return people.filter((p) => [p.first_name, p.middle_name, p.last_name, p.nickname, p.occupation, p.city, p.notes].some((value) => value.toLocaleLowerCase().includes(term)));
  }, [people, query]);

  function openCreate() { setEditing(null); setDraft(blankDraft); setModal(true); }
  function openEdit(person: Person) { setEditing(person); setDraft({ first_name: person.first_name, middle_name: person.middle_name, last_name: person.last_name, nickname: person.nickname, date_of_birth: person.date_of_birth ?? "", occupation: person.occupation, city: person.city, notes: person.notes }); setModal(true); }
  async function submitPerson(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.first_name.trim() && !draft.last_name.trim()) return;
    try { await savePerson(draft, editing?.id); if (editing) setSelectedPerson((current) => current?.id === editing.id ? { ...current, ...draft, updated_at: new Date().toISOString() } : current); setModal(false); setNotice(editing ? "Profile updated" : "Profile created"); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save this profile."); }
  }
  async function runPersonAction(person: Person, action: "archive" | "trash" | "restore" | "favorite" | "delete") {
    if (action === "delete" && confirmDeletes && !window.confirm(`Permanently delete ${displayName(person)}? This cannot be undone.`)) return;
    try {
      if (action === "favorite") await setFavorite(person);
      else if (action === "delete") await permanentlyDelete(person);
      else await movePerson(person, action);
      setNotice(action === "favorite" ? (person.favorite ? "Removed from favorites" : "Added to favorites") : action === "delete" ? "Profile permanently deleted" : action === "trash" ? "Moved to trash" : action === "archive" ? "Profile archived" : "Profile restored");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update this profile."); }
  }

  const isPeoplePage = ["All People", "Recently Added", "Recently Updated", "Favorites", "Archived", "Trash"].includes(page);
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><span /></div><div className="brand-name">VOID<span>MANAGER</span><small>PERSONAL INTELLIGENCE</small></div></div>
      <div className="workspace-pill"><div className="workspace-avatar">V</div><div><strong>Local workspace</strong><small>Personal · Offline</small></div><ChevronDown size={14}/></div>
      <nav className="nav-scroll" aria-label="Main navigation">
        <NavItem label="Dashboard" page={page} onSelect={navigate}/>
        <div className="nav-label">PEOPLE <button aria-label="Add person" onClick={openCreate}><Plus size={13}/></button></div>
        <NavItem label="All People" page={page} onSelect={navigate} count={isDesktop ? stats.people : undefined}/>
        <NavItem label="Recently Added" page={page} onSelect={navigate}/><NavItem label="Recently Updated" page={page} onSelect={navigate}/><NavItem label="Favorites" page={page} onSelect={navigate}/><NavItem label="Archived" page={page} onSelect={navigate}/><NavItem label="Trash" page={page} onSelect={navigate}/>
        <div className="nav-label">ORGANIZE <button aria-label="Add group" onClick={() => navigate("All Groups")}><Plus size={13}/></button></div>
        <NavItem label="All Groups" page={page} onSelect={navigate}/><NavItem label="Manual Groups" page={page} onSelect={navigate}/><NavItem label="Smart Groups" page={page} onSelect={navigate}/><NavItem label="Suggested Groups" page={page} onSelect={navigate}/><NavItem label="Tags" page={page} onSelect={navigate}/>
        <div className="nav-label">LIBRARY</div><NavItem label="Files & Documents" page={page} onSelect={navigate}/><NavItem label="Search" page={page} onSelect={navigate}/><NavItem label="Activity" page={page} onSelect={navigate}/>
        <div className="nav-label">DATA MANAGEMENT</div><NavItem label="Import" page={page} onSelect={navigate}/><NavItem label="Export" page={page} onSelect={navigate}/><NavItem label="Backup Management" page={page} onSelect={navigate}/><NavItem label="Settings" page={page} onSelect={navigate}/>
      </nav>
      <div className="sidebar-bottom"><div className="privacy-card"><div className="privacy-icon"><LockKeyhole size={15}/></div><div><strong>Your data stays here</strong><p>Stored locally on this device.<br/>No cloud. No tracking.</p></div><ShieldCheck size={14} className="privacy-check"/></div><div className="account-row"><div className="account-avatar">B</div><div><strong>Behnood</strong><small>Administrator</small></div><MoreHorizontal size={17}/></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={13}/><strong>{page}</strong></div><div className="top-actions"><button className="quick-search" onClick={() => {navigate("Search");document.getElementById("global-search")?.focus()}}><Search size={15}/><span>Search everything…</span><kbd><Command size={11}/> K</kbd></button><span className="top-divider"/><div className="offline-state"><span/> Local only</div><button className="icon-button" aria-label="Settings" onClick={() => navigate("Settings")}><Settings2 size={17}/></button></div></header>
      <div className="content-scroll">
        {error && <div className="status-banner"><div className="banner-symbol"><LockKeyhole size={17}/></div><div><strong>{isDesktop ? "Could not open your local database" : "Desktop workspace preview"}</strong><p>{error}</p></div>{isDesktop && <button className="button button-quiet" onClick={() => void refresh()}>Retry</button>}</div>}
        {selectedPerson ? <PersonProfile person={selectedPerson} onBack={() => { setSelectedPerson(null); void refresh(); }} onEdit={() => openEdit(selectedPerson)} onUpdated={(person) => { setSelectedPerson(person); void refresh(); }}/> : page === "Dashboard" ? <Dashboard stats={stats} busy={busy} onCreate={openCreate} onNavigate={navigate} onRefresh={refresh} showWelcome={showWelcome} showCompletion={showCompletion}/> : isPeoplePage ? <PeoplePage page={page} people={filteredPeople} allCount={people.length} query={query} setQuery={setQuery} busy={busy} onCreate={openCreate} onEdit={openEdit} onOpen={setSelectedPerson} onAction={runPersonAction}/> : page === "Tags" ? <TagsPage/> : page === "All Groups" || page === "Manual Groups" || page === "Smart Groups" ? <GroupsPage page={page}/> : page === "Suggested Groups" ? <SuggestedGroupsPage/> : page === "Search" ? <SearchPage onOpen={setSelectedPerson}/> : page === "Files & Documents" ? <FilesPage onOpenPerson={setSelectedPerson}/> : page === "Activity" ? <ActivityPage/> : page === "Import" || page === "Export" || page === "Backup Management" ? <DataManagementPage mode={page} onRestored={() => void refresh()}/> : page === "Settings" ? <SettingsPage onNavigate={navigate} confirmDeletes={confirmDeletes} onConfirmDeletesChange={(value) => { localStorage.setItem("voidmanager.confirmDeletes", String(value)); setConfirmDeletes(value); }} showWelcome={showWelcome} onShowWelcomeChange={(value) => { localStorage.setItem("voidmanager.dashboard.welcome", String(value)); setShowWelcome(value); }} showCompletion={showCompletion} onShowCompletionChange={(value) => { localStorage.setItem("voidmanager.dashboard.completion", String(value)); setShowCompletion(value); }}/> : <ComingSoon page={page} onNavigate={navigate}/>}
      </div>
    </main>
    {modal && <PersonModal draft={draft} setDraft={setDraft} editing={editing} onClose={() => setModal(false)} onSubmit={submitPerson}/>}
    {notice && <div className="toast"><span className="toast-dot"/>{notice}<button aria-label="Dismiss" onClick={() => setNotice("")}><X size={14}/></button></div>}
  </div>;
}

function NavItem({ label, page, onSelect, count }: { label: Page; page: Page; onSelect: (page: Page) => void; count?: number }) {
  const Icon = iconFor[label] ?? ContactRound;
  return <button className={`nav-item${page === label ? " active" : ""}`} onClick={() => onSelect(label)}><Icon size={16}/><span>{label}</span>{count !== undefined && <em>{count}</em>}</button>;
}

function Dashboard({ stats, busy, onCreate, onNavigate, onRefresh, showWelcome, showCompletion }: { stats: {people:number;groups:number;smartGroups:number;tags:number;files:number;storageBytes:number;completion:number;activities:Activity[]}; busy:boolean; onCreate:()=>void; onNavigate:(page:Page)=>void; onRefresh:()=>void; showWelcome:boolean; showCompletion:boolean }) {
  return <div className="page-wrap dashboard-page">
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> {todayLabel}</div><h1>Your overview<span className="heading-period">.</span></h1><p className="subheading">A clear view of your personal knowledge base.</p></div><button className="button button-primary" onClick={onCreate}><Plus size={16}/> Add person</button></div>
    {showWelcome && <section className="welcome-strip"><div className="welcome-orb orb-one"/><div className="welcome-orb orb-two"/><div className="welcome-copy"><span className="welcome-kicker"><Sparkles size={13}/> YOUR PRIVATE WORKSPACE</span><h2>Everything connected.<br/><span>Nothing leaves your device.</span></h2><p>Build a thoughtful, well-sourced picture of the people in your life.</p></div><div className="welcome-art"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="orbit-core"><div className="orbit-glyph"><UsersRound size={24}/></div></div><div className="orbit-node node-one"><ContactRound size={15}/></div><div className="orbit-node node-two"><Tag size={14}/></div><div className="orbit-node node-three"><FileText size={14}/></div></div><div className="welcome-footer"><span><span className="pulse"/> LOCAL DATABASE READY</span><span>ENCRYPTION PREPARATION <strong>READY</strong></span></div></section>}
    <div className="section-heading"><div><h3>Workspace snapshot</h3><p>Your data, at a glance</p></div><button className="text-button" onClick={onRefresh}>Refresh <ChevronRight size={14}/></button></div>
    <section className="metric-grid"><Metric label="PEOPLE" value={stats.people} icon={UsersRound} detail="Active profiles" tone="gold" busy={busy}/><Metric label="GROUPS" value={stats.groups} icon={FolderKanban} detail={`${stats.smartGroups} smart`} tone="green" busy={busy}/><Metric label="TAGS" value={stats.tags} icon={Hash} detail="Across your profiles" tone="red" busy={busy}/>{showCompletion && <div className="metric-card completion-card"><div className="metric-top"><span>PROFILE COMPLETION</span><div className="metric-icon tone-muted"><SlidersHorizontal size={16}/></div></div><div className="completion-center"><div className="completion-ring"><span>{busy ? "—" : `${stats.completion}%`}<small>AVG.</small></span></div><div><strong>{stats.people ? "Across active profiles" : "No profiles yet"}</strong><p>Based on eight core identity<br/>and contact fields.</p></div></div><div className="metric-foot"><span>FILES</span><span>{busy ? "—" : `${stats.files.toLocaleString()} · ${(stats.storageBytes / 1048576).toFixed(1)} MB`}</span></div></div>}</section>
    <section className="dashboard-lower"><div className="panel activity-panel"><div className="panel-heading"><div><h3>Recent activity</h3><p>A record of changes in your workspace</p></div><button className="icon-button" aria-label="More activity" onClick={() => onNavigate("Activity")}><MoreHorizontal size={17}/></button></div>{stats.activities.length ? <div className="activity-list">{stats.activities.map((a) => <div className="activity-row" key={a.id}><div className="activity-marker"><ContactRound size={14}/></div><div className="activity-copy"><strong>{a.description}</strong><span>People · {a.action.replace("person.", "")}</span></div><time>{timeLabel(a.created_at)}</time></div>)}</div> : <div className="activity-empty"><div className="empty-icon"><Clock3 size={18}/></div><strong>Your activity will appear here</strong><span>Profile changes and workspace events are recorded locally.</span></div>}<button className="panel-link" onClick={() => onNavigate("Activity")}>View activity log <ChevronRight size={14}/></button></div>
      <div className="right-stack"><div className="panel quick-panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Keep your workspace moving</p></div><Sparkles size={15} className="gold-icon"/></div><button className="quick-action" onClick={onCreate}><div className="action-icon action-gold"><Plus size={16}/></div><span><strong>Create a profile</strong><small>Start with the essentials</small></span><ChevronRight size={15}/></button><button className="quick-action" onClick={() => onNavigate("Import")}><div className="action-icon action-slate"><ArrowDownToLine size={15}/></div><span><strong>Import your data</strong><small>JSON or CSV · Preview first</small></span><ChevronRight size={15}/></button></div><div className="storage-card"><div className="storage-top"><div className="storage-icon"><Globe2 size={16}/></div><span>LOCAL STORAGE</span><button className="icon-button" aria-label="Storage information"><MoreHorizontal size={16}/></button></div><strong>Only on this device</strong><p>Your profiles, files, and sources stay inside your local workspace.</p><div className="storage-foot"><span><span className="storage-dot"/> DATABASE</span><button onClick={() => onNavigate("Settings")}>Manage settings <ChevronRight size={12}/></button></div></div></div>
    </section>
  </div>;
}

function Metric({label,value,icon:Icon,detail,tone,busy}:{label:string;value:number;icon:typeof UsersRound;detail:string;tone:string;busy:boolean}) { return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className={`metric-icon tone-${tone}`}><Icon size={16}/></div></div><div className="metric-value">{busy ? "—" : value.toLocaleString()}</div><div className="metric-foot"><span>{detail}</span><span className="metric-decoration"><i/><i/><i/><i/><i/><i/></span></div></div>; }

function PeoplePage({page,people,allCount,query,setQuery,busy,onCreate,onEdit,onOpen,onAction}:{page:Page;people:Person[];allCount:number;query:string;setQuery:(v:string)=>void;busy:boolean;onCreate:()=>void;onEdit:(p:Person)=>void;onOpen:(p:Person)=>void;onAction:(p:Person,a:"archive"|"trash"|"restore"|"favorite"|"delete")=>void}) {
  const archived = page === "Archived", trash = page === "Trash";
  return <div className="page-wrap people-page"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> PEOPLE DIRECTORY</div><h1>{page}<span className="heading-period">.</span></h1><p className="subheading">{archived ? "Profiles set aside for later." : trash ? "Restore profiles or remove them permanently." : "A considered record of the people you know."}</p></div><button className="button button-primary" onClick={onCreate}><Plus size={16}/> Add person</button></div>
    <div className="people-toolbar"><div className="people-summary"><span className="summary-count">{busy ? "—" : people.length}</span><span>{people.length === 1 ? "profile" : "profiles"}{query ? ` · ${allCount} total` : " in view"}</span></div><div className="table-actions"><label className="table-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Filter visible profiles…"/><kbd>/</kbd></label><span className="sort-label"><SlidersHorizontal size={14}/> Sorted by {page === "Recently Added" ? "date added" : "recent activity"} <ChevronDown size={14}/></span></div></div>
    <div className="table-wrap"><table><thead><tr><th>PERSON</th><th>OCCUPATION</th><th>LOCATION</th><th>DATE ADDED</th><th>STATUS</th><th></th></tr></thead><tbody>{people.map((person,i)=><tr key={person.id}><td><button className="person-cell" onClick={()=>onOpen(person)}><span className={`person-avatar avatar-${i%5}`}>{initials(person)}</span><span><strong>{displayName(person)}</strong><small>{person.nickname ? `“${person.nickname}”` : person.date_of_birth ? `Born ${dateLabel(person.date_of_birth)}` : "Personal profile"}</small></span></button></td><td>{person.occupation || <span className="muted-value">Not set</span>}</td><td>{person.city || <span className="muted-value">Not set</span>}</td><td>{dateLabel(person.created_at.slice(0,10))}</td><td><span className={`status-chip ${person.favorite ? "status-favorite" : archived ? "status-archived" : trash ? "status-trash" : "status-active"}`}><i/>{person.favorite && !archived && !trash ? "Favorite" : archived ? "Archived" : trash ? "In trash" : "Active"}</span></td><td><div className="row-actions"><button className="icon-button star-action" title={person.favorite ? "Remove favorite" : "Add favorite"} onClick={()=>onAction(person,"favorite")}><Bookmark size={15} fill={person.favorite ? "currentColor" : "none"}/></button><button className="icon-button row-menu" title="Edit profile" onClick={()=>onEdit(person)}><MoreHorizontal size={17}/></button><div className="action-popover"><button onClick={()=>onOpen(person)}>View profile</button><button onClick={()=>onEdit(person)}>Edit profile</button>{trash ? <><button onClick={()=>onAction(person,"restore")}>Restore profile</button><button className="danger-option" onClick={()=>onAction(person,"delete")}>Delete permanently</button></> : <><button onClick={()=>onAction(person,archived ? "restore" : "archive")}>{archived ? "Restore profile" : "Archive profile"}</button><button className="danger-option" onClick={()=>onAction(person,"trash")}>Move to trash</button></>}</div></div></td></tr>)}</tbody></table>{!people.length && <div className="table-empty"><div className="empty-icon"><ContactRound size={19}/></div><strong>{busy ? "Loading profiles…" : query ? "No matching profiles" : archived ? "No archived profiles" : trash ? "Trash is empty" : "Your directory starts here"}</strong><span>{busy ? "Opening your local workspace." : query ? "Try a different search term." : archived ? "Archived people will appear here." : trash ? "Deleted profiles can be restored from this view." : "Add a person to create your first profile."}</span>{!busy && !query && !archived && !trash && <button className="button button-secondary" onClick={onCreate}><Plus size={15}/> Add your first person</button>}</div>}</div>
    <div className="table-footer"><span>Showing {people.length ? 1 : 0}–{people.length} of {people.length} profiles</span><div><button disabled><ChevronLeft size={14}/></button><span>Page 1 of 1</span><button disabled><ChevronRight size={14}/></button></div></div>
  </div>;
}

function ComingSoon({page,onNavigate}:{page:Page;onNavigate:(page:Page)=>void}) { return <div className="page-wrap coming-page"><div className="eyebrow"><span className="eyebrow-line"/> VOIDMANAGER WORKSPACE</div><div className="coming-card"><div className="coming-icon"><BriefcaseBusiness size={21}/></div><span className="coming-label">IN THE WORKS</span><h1>{page}<span className="heading-period">.</span></h1><p>This workspace is part of the VoidManager roadmap. Your local profile database and people directory are ready to use.</p><div className="coming-divider"/><div className="coming-next"><span>AVAILABLE NOW</span><button onClick={()=>onNavigate("All People")}><UsersRound size={15}/> Open people directory <ChevronRight size={14}/></button><button onClick={()=>onNavigate("Dashboard")}><LayoutGrid size={15}/> Return to overview <ChevronRight size={14}/></button></div></div><div className="coming-foot"><ShieldCheck size={14}/> Built for a private, offline-first workspace</div></div>; }

function PersonModal({draft,setDraft,editing,onClose,onSubmit}:{draft:PersonDraft;setDraft:React.Dispatch<React.SetStateAction<PersonDraft>>;editing:Person|null;onClose:()=>void;onSubmit:(e:React.FormEvent<HTMLFormElement>)=>void}) {
  function field(name:keyof PersonDraft,label:string,wide=false,type="text") { return <label className={`form-field${wide?" form-wide":""}`}><span>{label}</span>{name === "notes" ? <textarea value={draft[name] ?? ""} onChange={e=>setDraft(current=>({...current,[name]:e.target.value}))} placeholder="Add context you want to remember…"/> : <input type={type} value={draft[name] ?? ""} onChange={e=>setDraft(current=>({...current,[name]:e.target.value}))} placeholder={label === "First name" ? "e.g. Behnood" : ""}/>}</label>; }
  return <div className="modal-scrim" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><form className="person-modal" onSubmit={onSubmit}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> PERSONAL DATA</div><h2>{editing?"Edit profile":"New person"}</h2><p>Start with the details you know. You can add more later.</p></div><button className="icon-button" type="button" aria-label="Close" onClick={onClose}><X size={18}/></button></div><div className="form-grid">{field("first_name","First name")}{field("middle_name","Middle name")}{field("last_name","Last name")}{field("nickname","Nickname")}{field("date_of_birth","Date of birth",false,"date")}{field("occupation","Occupation")}{field("city","City")}{field("notes","General notes",true)}</div><div className="modal-bottom"><span><ShieldCheck size={14}/> Saved to this device only</span><div><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit"><Plus size={15}/>{editing?"Save changes":"Create profile"}</button></div></div></form></div>;
}
