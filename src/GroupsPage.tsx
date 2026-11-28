import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BriefcaseBusiness, ChevronRight, Folder, Heart, House, MoreHorizontal, Plus, Search, Sparkles, Star, Trash2, UsersRound, X } from "lucide-react";
import { deleteGroup, listGroupMembers, listGroups, listPeople, saveGroup, setGroupMember } from "./db";
import type { GroupRecord, Person } from "./types";
import "./groups.css";

const colors = ["#c5aa50", "#8ba178", "#b8736e", "#7d9caa", "#9b87b5", "#cf986b", "#7da89b", "#b48a9a"];
const icons = ["users", "folder", "briefcase", "heart", "sparkles", "home", "star"];
const iconComponent = { users: UsersRound, folder: Folder, briefcase: BriefcaseBusiness, heart: Heart, sparkles: Sparkles, home: House, star: Star };
function GroupIcon({ name, size = 17 }: { name: string; size?: number }) { const Icon = iconComponent[name as keyof typeof iconComponent] ?? UsersRound; return <Icon size={size}/>; }
function initials(person: Person) { return `${person.first_name[0] ?? ""}${person.last_name[0] ?? person.first_name[1] ?? ""}`.toUpperCase() || "?"; }
function displayName(person: Person) { return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(" ") || "Untitled profile"; }

export default function GroupsPage() {
  const [groups, setGroups] = useState<GroupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<GroupRecord | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [memberQuery, setMemberQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<GroupRecord | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(colors[0]);
  const [icon, setIcon] = useState(icons[0]);
  const [error, setError] = useState("");

  async function refreshGroups() {
    setLoading(true);
    try { const rows = await listGroups(); setGroups(rows); if (selected) setSelected(rows.find((group) => group.id === selected.id) ?? null); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to load groups."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refreshGroups(); }, []);
  useEffect(() => {
    if (!selected) return;
    void Promise.all([listPeople("active"), listGroupMembers(selected.id)]).then(([all, assigned]) => { setPeople(all); setMembers(assigned); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to load group members."));
  }, [selected?.id]);

  const filteredGroups = useMemo(() => { const term = query.trim().toLocaleLowerCase(); return groups.filter((group) => !term || `${group.name} ${group.description}`.toLocaleLowerCase().includes(term)); }, [groups, query]);
  const filteredPeople = useMemo(() => { const term = memberQuery.trim().toLocaleLowerCase(); return people.filter((person) => !term || displayName(person).toLocaleLowerCase().includes(term) || person.occupation.toLocaleLowerCase().includes(term)); }, [people, memberQuery]);

  function createGroup() { setEditing(null); setName(""); setDescription(""); setColor(colors[0]); setIcon(icons[0]); setModal(true); }
  function editGroup(group: GroupRecord) { setEditing(group); setName(group.name); setDescription(group.description); setColor(group.color); setIcon(group.icon); setModal(true); }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await saveGroup(name, description, color, icon, editing?.id); setModal(false); await refreshGroups(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save this group. Check that its name is unique."); }
  }
  async function remove(group: GroupRecord) {
    if (!window.confirm(`Delete “${group.name}”? ${group.member_count} people will be removed from this group.`)) return;
    try { await deleteGroup(group); setSelected(null); await refreshGroups(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to delete this group."); }
  }
  async function toggleMember(person: Person, assigned: boolean) {
    if (!selected) return;
    try {
      await setGroupMember(selected, person, assigned);
      setMembers((current) => assigned ? [...current, person].sort((a,b) => displayName(a).localeCompare(displayName(b))) : current.filter((item) => item.id !== person.id));
      await refreshGroups();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update group membership."); }
  }

  return <div className="page-wrap groups-page">{selected ? <><div className="group-back-row"><button className="back-link" onClick={() => { setSelected(null); setMemberQuery(""); }}><ArrowLeft size={15}/> All groups</button><span>/</span><span>{selected.name}</span></div><section className="group-detail-hero" style={{ "--group-color": selected.color } as React.CSSProperties}><div className="group-detail-icon"><GroupIcon name={selected.icon} size={22}/></div><div className="group-detail-copy"><span className="section-kicker">MANUAL GROUP</span><h1>{selected.name}<span className="heading-period">.</span></h1><p>{selected.description || "No description added."}</p></div><div className="group-detail-actions"><button className="button button-secondary" onClick={() => editGroup(selected)}>Edit group</button><button className="icon-button group-remove" aria-label="Delete group" onClick={() => void remove(selected)}><Trash2 size={15}/></button></div></section><div className="group-members-toolbar"><div><h2>Members <span>{members.length}</span></h2><p>People can belong to more than one group.</p></div><label><Search size={14}/><input value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} placeholder="Find a person…"/></label></div>{error && <div className="group-error">{error}<button onClick={() => setError("")}><X size={13}/></button></div>}<div className="group-members-grid" style={{ "--group-color": selected.color } as React.CSSProperties}>{filteredPeople.map((person, index) => { const assigned = members.some((member) => member.id === person.id); return <label className={`group-member-option${assigned ? " assigned" : ""}`} key={person.id}><input type="checkbox" checked={assigned} onChange={(event) => void toggleMember(person, event.target.checked)}/><span className={`person-avatar avatar-${index % 5}`}>{initials(person)}</span><span className="group-member-name"><strong>{displayName(person)}</strong><small>{person.occupation || "Personal profile"}</small></span>{assigned && <span className="group-member-mark" style={{ color: selected.color }}>IN GROUP</span>}</label>; })}{!filteredPeople.length && <div className="group-no-people">{people.length ? "No profiles match your search." : "Create a person profile to add the first member."}</div>}</div></> : <><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> ORGANIZE / COLLECTIONS</div><h1>Groups<span className="heading-period">.</span></h1><p className="subheading">Bring related people together in focused collections.</p></div><button className="button button-primary" onClick={createGroup}><Plus size={16}/> Create group</button></div><div className="groups-intro"><div className="groups-intro-icon"><UsersRound size={18}/></div><div><strong>Manual groups</strong><p>Curate memberships yourself. Smart and suggested groups will use explainable rules in a later phase.</p></div><span>{groups.length} GROUPS</span></div>{error && <div className="group-error">{error}<button onClick={() => setError("")}><X size={13}/></button></div>}<div className="groups-toolbar"><span>{filteredGroups.length} {filteredGroups.length === 1 ? "group" : "groups"} in your workspace</span><label><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a group…"/></label></div>{filteredGroups.length ? <div className="groups-grid">{filteredGroups.map((group) => <article className="group-card" key={group.id} onClick={() => setSelected(group)} style={{ "--group-color": group.color } as React.CSSProperties}><div className="group-card-top"><div className="group-card-icon"><GroupIcon name={group.icon}/></div><button onClick={(event) => { event.stopPropagation(); editGroup(group); }} aria-label={`Edit ${group.name}`}><MoreHorizontal size={17}/></button></div><h2>{group.name}</h2><p>{group.description || "A manual collection of people."}</p><div className="group-card-foot"><span><UsersRound size={13}/>{group.member_count} {group.member_count === 1 ? "member" : "members"}</span><button onClick={(event) => { event.stopPropagation(); setSelected(group); }}>Open group <ChevronRight size={13}/></button></div></article>)}</div> : <div className="groups-empty"><div className="empty-icon"><Folder size={18}/></div><strong>{loading ? "Loading groups…" : query ? "No groups match that search" : "Create your first group"}</strong><span>{query ? "Try a different search term." : "A group is a hand-picked collection that can include any profile."}</span>{!loading && !query && <button className="button button-secondary" onClick={createGroup}><Plus size={14}/> Create manual group</button>}</div>}</>}
    {modal && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}><form className="person-modal group-modal" onSubmit={submit}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> MANUAL COLLECTION</div><h2>{editing ? "Edit group" : "Create a group"}</h2><p>Name this collection and give it a visual marker.</p></div><button className="icon-button" type="button" aria-label="Close" onClick={() => setModal(false)}><X size={17}/></button></div><div className="group-form-body"><label className="form-field"><span>Group name</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required/></label><label className="form-field group-description"><span>Description</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} placeholder="What brings these people together?"/></label><label className="form-field"><span>Group icon</span><select value={icon} onChange={(event) => setIcon(event.target.value)}>{icons.map((entry) => <option key={entry} value={entry}>{entry[0].toUpperCase() + entry.slice(1)}</option>)}</select></label><div className="group-color-label">COLOR</div><div className="tag-colors">{colors.map((entry) => <button type="button" key={entry} className={color === entry ? "chosen" : ""} style={{ "--tag-color": entry } as React.CSSProperties} aria-label={`Choose ${entry}`} onClick={() => setColor(entry)}/>)}</div></div><div className="modal-bottom"><span><GroupIcon name={icon} size={14}/> <b style={{ color }}> {name || "New group"}</b></span><div><button type="button" className="button button-secondary" onClick={() => setModal(false)}>Cancel</button><button className="button button-primary"><Plus size={14}/>{editing ? "Save group" : "Create group"}</button></div></div></form></div>}
  </div>;
}
