import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, BriefcaseBusiness, CalendarDays, Check, ChevronRight, CircleUserRound, FileText, Heart, MapPin, MoreHorizontal, Plus, ShieldCheck, Tag as TagIcon, Trash2, UserRound, UsersRound, Clock3 } from "lucide-react";
import { addCharacteristic, addCustomField, addRelationshipType, deleteCustomField, deleteRelationship, displayName, getProfilePhoto, listCharacteristics, listCustomFields, listPersonTags, listPersonGroups, listGroups, listRelationships, listRelationshipTypes, listTags, listPeople, listPersonActivity, removeCharacteristic, saveCustomFieldValue, saveRelationship, saveProfilePhoto, setGroupMember, setPersonTag, updatePersonalDetails } from "./db";
import type { Activity, Characteristic, CustomField, CustomFieldType, GroupRecord, PersonalDetails, Person, PersonTag, RelationshipRecord, RelationshipType, TagRecord } from "./types";
import ProfileDocuments from "./ProfileDocuments";
import SocialData from "./SocialData";
import "./profile.css";

const tabs = ["Overview", "Personal Data", "Characteristics", "Relationships", "Groups & Tags", "Files & Documents", "Social Data", "Sources & Evidence", "Activity History"] as const;
type Tab = typeof tabs[number];
const categories = ["Interests", "Hobbies", "Skills", "Expertise", "Languages", "Personal Description"];
const detailFields: { key: keyof PersonalDetails; label: string; type?: string; wide?: boolean }[] = [
  { key: "place_of_birth", label: "Place of birth" }, { key: "gender", label: "Gender" },
  { key: "father_name", label: "Father's name" }, { key: "mother_name", label: "Mother's name" },
  { key: "phone_numbers", label: "Phone numbers", wide: true }, { key: "email_addresses", label: "Email addresses", wide: true },
  { key: "national_id", label: "National ID" }, { key: "address", label: "Address", wide: true },
  { key: "country", label: "Country" }, { key: "city", label: "City" },
  { key: "occupation", label: "Occupation" }, { key: "education", label: "Education" },
  { key: "workplace", label: "Workplace" }, { key: "blood_group", label: "Blood group" },
  { key: "marital_status", label: "Marital status" }, { key: "relationship_status", label: "Relationship status" },
  { key: "website", label: "Website", type: "url", wide: true },
];
const detailKeys = detailFields.map((item) => item.key);

function blankDetails(person: Person): PersonalDetails {
  return Object.fromEntries(detailKeys.map((key) => [key, person[key] ?? ""])) as PersonalDetails;
}
function initials(person: Person) { return `${person.first_name[0] ?? ""}${person.last_name[0] ?? person.first_name[1] ?? ""}`.toUpperCase() || "?"; }
function formattedDate(value: string | null) { return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(`${value}T00:00:00`)) : "Not added"; }

export default function PersonProfile({ person, onBack, onEdit, onUpdated }: { person: Person; onBack: () => void; onEdit: () => void; onUpdated: (person: Person) => void }) {
  const [activeTab, setActiveTab] = useState<Tab>("Overview");
  const [details, setDetails] = useState<PersonalDetails>(() => blankDetails(person));
  const [items, setItems] = useState<Characteristic[]>([]);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [fieldModal, setFieldModal] = useState(false);
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldType, setFieldType] = useState<CustomFieldType>("text");
  const [fieldOptions, setFieldOptions] = useState("");
  const [tagLibrary, setTagLibrary] = useState<TagRecord[]>([]);
  const [personTags, setPersonTags] = useState<PersonTag[]>([]);
  const [groupLibrary, setGroupLibrary] = useState<GroupRecord[]>([]);
  const [personGroups, setPersonGroups] = useState<GroupRecord[]>([]);
  const [relationshipTypes, setRelationshipTypes] = useState<RelationshipType[]>([]);
  const [relationships, setRelationships] = useState<RelationshipRecord[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const [relationshipPeople, setRelationshipPeople] = useState<Person[]>([]);
  const [relationshipModal, setRelationshipModal] = useState(false);
  const [editingRelationship, setEditingRelationship] = useState<RelationshipRecord | null>(null);
  const [relatedPersonId, setRelatedPersonId] = useState("");
  const [relationshipTypeId, setRelationshipTypeId] = useState("");
  const [newRelationshipType, setNewRelationshipType] = useState("");
  const [relationshipDescription, setRelationshipDescription] = useState("");
  const [relationshipDate, setRelationshipDate] = useState("");
  const [relationshipNotes, setRelationshipNotes] = useState("");
  const [category, setCategory] = useState(categories[0]);
  const [customCategory, setCustomCategory] = useState("");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { setDetails(blankDetails(person)); }, [person]);
  useEffect(() => {
    let cancelled = false; let loadedUrl = "";
    void (async () => { const photo = await getProfilePhoto(person.id); if (!photo) { if (!cancelled) setProfilePhotoUrl(""); return; } const bytes = await invoke<number[]>("read_managed_file", { storageName: photo.storage_name }); loadedUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: photo.media_type })); if (cancelled) URL.revokeObjectURL(loadedUrl); else setProfilePhotoUrl(loadedUrl); })().catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load the profile picture."); });
    return () => { cancelled = true; if (loadedUrl) URL.revokeObjectURL(loadedUrl); };
  }, [person.id]);
  useEffect(() => () => { if (profilePhotoUrl) URL.revokeObjectURL(profilePhotoUrl); }, [profilePhotoUrl]);
  useEffect(() => {
    if (activeTab !== "Personal Data") return;
    void listCustomFields(person.id).then((fields) => {
      setCustomFields(fields);
      setCustomValues(Object.fromEntries(fields.map((field) => [field.id, field.value ?? ""])));
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to load custom fields."));
  }, [activeTab, person.id]);
  useEffect(() => {
    if (activeTab !== "Groups & Tags") return;
    void Promise.all([listTags(), listPersonTags(person.id), listGroups("manual"), listPersonGroups(person.id)]).then(([all, assigned, groups, assignedGroups]) => { setTagLibrary(all); setPersonTags(assigned); setGroupLibrary(groups); setPersonGroups(assignedGroups); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to load profile tags."));
  }, [activeTab, person.id]);
  useEffect(() => {
    if (activeTab !== "Relationships") return;
    void Promise.all([listRelationships(person.id), listRelationshipTypes(), listPeople("active")]).then(([relations, types, people]) => {
      setRelationships(relations); setRelationshipTypes(types); setRelationshipPeople(people.filter((candidate) => candidate.id !== person.id));
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to load relationships."));
  }, [activeTab, person.id]);
  useEffect(() => { if (activeTab === "Activity History") void listPersonActivity(person.id).then(setActivity).catch((e) => setError(e instanceof Error ? e.message : "Unable to load profile activity.")); }, [activeTab, person.id]);
  useEffect(() => {
    if (activeTab !== "Overview" && activeTab !== "Characteristics") return;
    void listCharacteristics(person.id).then(setItems).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to load characteristics."));
  }, [activeTab, person.id]);

  const grouped = useMemo(() => items.reduce<Record<string, Characteristic[]>>((result, item) => {
    (result[item.category] ??= []).push(item);
    return result;
  }, {}), [items]);

  async function saveDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      await updatePersonalDetails(person, details);
      const updated = { ...person, ...details, updated_at: new Date().toISOString() };
      onUpdated(updated); setMessage("Personal data saved");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save personal data."); }
    finally { setSaving(false); }
  }

  async function addItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosenCategory = category === "Other" ? customCategory.trim() : category;
    if (!chosenCategory || !value.trim()) return;
    try {
      await addCharacteristic(person, chosenCategory, value);
      setItems(await listCharacteristics(person.id)); setValue(""); setMessage("Characteristic added");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to add characteristic."); }
  }

  async function deleteItem(item: Characteristic) {
    try { await removeCharacteristic(item); setItems((current) => current.filter((entry) => entry.id !== item.id)); setMessage("Characteristic removed"); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to remove characteristic."); }
  }

  async function createCustomField(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const options = fieldOptions.split(",").map((option) => option.trim()).filter(Boolean);
    try {
      await addCustomField(fieldLabel, fieldType, options);
      const fields = await listCustomFields(person.id);
      setCustomFields(fields); setCustomValues((current) => ({ ...current, ...Object.fromEntries(fields.map((field) => [field.id, field.value ?? ""])) }));
      setFieldLabel(""); setFieldOptions(""); setFieldType("text"); setFieldModal(false); setMessage("Custom field created");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create the custom field."); }
  }

  async function persistCustomValue(field: CustomField) {
    try { await saveCustomFieldValue(person, field, customValues[field.id] ?? ""); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save the custom field value."); }
  }

  async function removeCustomField(field: CustomField) {
    if (!window.confirm(`Delete “${field.label}” and all of its saved profile values? This cannot be undone.`)) return;
    try {
      await deleteCustomField(field); setCustomFields((current) => current.filter((entry) => entry.id !== field.id));
      setCustomValues((current) => { const next = { ...current }; delete next[field.id]; return next; }); setMessage("Custom field removed");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to remove the custom field."); }
  }

  async function toggleTag(tag: PersonTag, assigned: boolean) {
    try {
      await setPersonTag(person, tag, assigned);
      setPersonTags((current) => assigned ? [...current, tag].sort((a, b) => a.name.localeCompare(b.name)) : current.filter((entry) => entry.id !== tag.id));
      setMessage(assigned ? `Added “${tag.name}”` : `Removed “${tag.name}”`);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update the tag assignment."); }
  }

  async function toggleGroup(group: GroupRecord, assigned: boolean) {
    try { await setGroupMember(group, person, assigned); setPersonGroups(await listPersonGroups(person.id)); setMessage(assigned ? `Added to ${group.name}` : `Removed from ${group.name}`); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update group membership."); }
  }

  function openRelationship(relation?: RelationshipRecord) {
    setEditingRelationship(relation ?? null);
    setRelatedPersonId(relation ? relation.direction === "incoming" ? relation.person_id : relation.related_person_id : "");
    setRelationshipTypeId(relation?.relationship_type_id ?? relationshipTypes[0]?.id ?? "");
    setNewRelationshipType(""); setRelationshipDescription(relation?.description ?? "");
    setRelationshipDate(relation?.date_added ?? new Date().toISOString().slice(0, 10));
    setRelationshipNotes(relation?.notes ?? ""); setRelationshipModal(true);
  }

  async function submitRelationship(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    try {
      if (!relatedPersonId) throw new Error("Select a person to connect to this profile.");
      let typeId = relationshipTypeId;
      if (typeId === "__new") { const created = await addRelationshipType(newRelationshipType); typeId = created.id; setRelationshipTypes((current) => [...current, created].sort((a,b) => a.name.localeCompare(b.name))); }
      if (!typeId) throw new Error("Select a relationship type.");
      await saveRelationship(person, relatedPersonId, typeId, relationshipDescription, relationshipDate, relationshipNotes, editingRelationship ?? undefined);
      setRelationships(await listRelationships(person.id)); setRelationshipModal(false); setMessage(editingRelationship ? "Relationship updated" : "Relationship added");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save this relationship."); }
  }

  async function removeRelationship(relation: RelationshipRecord) {
    const relatedName = [relation.related_first_name, relation.related_last_name].filter(Boolean).join(" ") || "this person";
    if (!window.confirm(`Remove the ${relation.type_name.toLowerCase()} relationship with ${relatedName}?`)) return;
    try { await deleteRelationship(person, relation); setRelationships((current) => current.filter((entry) => entry.id !== relation.id)); setMessage("Relationship removed"); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to remove this relationship."); }
  }

  async function changeProfilePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (!file) return;
    setSaving(true); setError("");
    try { await saveProfilePhoto(person, file); setProfilePhotoUrl(URL.createObjectURL(file)); setMessage("Profile picture updated"); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update the profile picture."); }
    finally { setSaving(false); }
  }

  function renderCustomValue(field: CustomField) {
    const current = customValues[field.id] ?? "";
    const update = (next: string) => setCustomValues((values) => ({ ...values, [field.id]: next }));
    const save = () => void persistCustomValue(field);
    if (field.field_type === "boolean") return <select value={current} onChange={(event) => update(event.target.value)} onBlur={save}><option value="">Not set</option><option value="true">Yes</option><option value="false">No</option></select>;
    if (field.field_type === "select") return <select value={current} onChange={(event) => update(event.target.value)} onBlur={save}><option value="">Choose an option…</option>{parseOptions(field.options_json).map((option) => <option key={option}>{option}</option>)}</select>;
    if (field.field_type === "multi_select") return <select className="custom-multi-select" multiple value={parseValueList(current)} onChange={(event) => update(JSON.stringify(Array.from(event.target.selectedOptions, (option) => option.value)))} onBlur={save}>{parseOptions(field.options_json).map((option) => <option key={option}>{option}</option>)}</select>;
    if (field.field_type === "multiline") return <textarea value={current} onChange={(event) => update(event.target.value)} onBlur={save} placeholder="Add a value…"/>;
    const type = field.field_type === "number" || field.field_type === "date" || field.field_type === "email" || field.field_type === "phone" || field.field_type === "url" ? ({ number: "number", date: "date", email: "email", phone: "tel", url: "url" } as const)[field.field_type] : "text";
    return <input type={type} value={current} onChange={(event) => update(event.target.value)} onBlur={save} placeholder="Add a value…"/>;
  }

  return <div className="profile-page">
    <div className="profile-back-row"><button className="back-link" onClick={onBack}><ArrowLeft size={15}/> People directory</button><span className="profile-crumb-sep">/</span><span>{displayName(person)}</span></div>
    <section className="profile-hero"><div className="profile-avatar">{profilePhotoUrl ? <img src={profilePhotoUrl} alt=""/> : initials(person)}</div><div className="profile-hero-copy"><div className="eyebrow"><span className="eyebrow-line"/> PERSON PROFILE</div><h1>{displayName(person)}<span className="heading-period">.</span></h1><p>{person.nickname ? `“${person.nickname}”` : "Personal record"}{person.occupation ? ` · ${person.occupation}` : ""}{person.city ? ` · ${person.city}` : ""}</p></div><div className="profile-hero-actions"><span className="profile-private"><ShieldCheck size={14}/> Stored locally</span><label className="button button-secondary profile-photo-picker">{saving ? "Saving…" : "Profile photo"}<input type="file" accept="image/*" disabled={saving} onChange={(event) => void changeProfilePhoto(event)}/></label><button className="button button-secondary" onClick={onEdit}>Edit name & notes</button></div></section>
    <nav className="profile-tabs" aria-label="Profile sections">{tabs.map((tab) => <button key={tab} className={activeTab === tab ? "selected" : ""} onClick={() => setActiveTab(tab)}>{tab}</button>)}</nav>
    {error && <div className="profile-message profile-error">{error}</div>}{message && !error && <div className="profile-message"><Check size={13}/>{message}</div>}
    {activeTab === "Overview" && <Overview person={person} items={items} onTab={setActiveTab}/>}
    {activeTab === "Personal Data" && <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">01 / IDENTITY & DETAILS</span><h2>Personal data</h2><p>Optional details are saved only when you choose to add them.</p></div></div><form onSubmit={saveDetails}><div className="profile-detail-grid">{detailFields.map((field) => <label key={field.key} className={`detail-field${field.wide ? " detail-wide" : ""}`}><span>{field.label}</span>{field.key === "phone_numbers" || field.key === "email_addresses" || field.key === "address" ? <textarea value={details[field.key]} onChange={(event) => setDetails((current) => ({ ...current, [field.key]: event.target.value }))} placeholder={field.key.includes("phone") ? "One per line" : field.key.includes("email") ? "One per line" : ""}/> : <input type={field.type ?? "text"} value={details[field.key]} onChange={(event) => setDetails((current) => ({ ...current, [field.key]: event.target.value }))}/>}</label>)}</div><div className="profile-form-footer"><span><ShieldCheck size={14}/> Values remain unverified unless you document a source.</span><button className="button button-primary" disabled={saving}>{saving ? "Saving…" : <><Check size={15}/> Save personal data</>}</button></div></form><div className="profile-notice"><CircleUserRound size={16}/><span><strong>Names and general notes</strong><small>Use “Edit name & notes” above to update the profile name, nickname, date of birth, and general notes.</small></span><button onClick={onEdit}>Edit profile <ChevronRight size={13}/></button></div><div className="custom-fields-section"><div className="custom-fields-heading"><div><span className="section-kicker">FLEXIBLE PROFILE DATA</span><h3>Custom fields</h3><p>Fields are reusable across profiles. Their values stay specific to this person.</p></div><button className="button button-secondary" onClick={() => { setError(""); setFieldModal(true); }}><Plus size={14}/> Add custom field</button></div>{customFields.length ? <div className="custom-fields-grid">{customFields.map((field) => <label className="detail-field custom-field" key={field.id}><span>{field.label}<small>{field.field_type.replace("_", " ")}</small><button type="button" aria-label={`Delete ${field.label}`} onClick={() => void removeCustomField(field)}><Trash2 size={12}/></button></span>{renderCustomValue(field)}</label>)}</div> : <div className="custom-fields-empty">No custom fields yet. Add one for information that does not fit the built-in profile fields.</div>}</div></section>}
    {activeTab === "Characteristics" && <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">02 / PERSONAL CONTEXT</span><h2>Characteristics</h2><p>Record interests, skills, languages, and other details in your own words.</p></div></div><form className="characteristic-form" onSubmit={addItem}><label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((entry) => <option key={entry}>{entry}</option>)}<option>Other</option></select></label>{category === "Other" && <label><span>Custom category</span><input value={customCategory} onChange={(event) => setCustomCategory(event.target.value)} placeholder="e.g. Volunteering" maxLength={80}/></label>}<label className="characteristic-value"><span>Characteristic</span><input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Add a detail…" maxLength={500}/></label><button className="button button-primary" disabled={!value.trim() || (category === "Other" && !customCategory.trim())}><Plus size={15}/> Add</button></form>{Object.keys(grouped).length ? <div className="characteristic-groups">{Object.entries(grouped).map(([group, entries]) => <div className="characteristic-group" key={group}><div className="characteristic-group-heading"><span>{group}</span><em>{entries.length}</em></div><div className="characteristic-chips">{entries.map((item) => <span className="characteristic-chip" key={item.id}>{item.value}<button aria-label={`Remove ${item.value}`} onClick={() => void deleteItem(item)}><Trash2 size={12}/></button></span>)}</div></div>)}</div> : <div className="characteristic-empty"><div className="empty-icon"><Heart size={17}/></div><strong>No characteristics yet</strong><span>Add details gradually; every entry is optional.</span></div>}</section>}
    {activeTab === "Relationships" && <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">03 / CONNECTIONS</span><h2>Relationships</h2><p>Link this profile to another person and describe the connection.</p></div><button className="button button-primary" onClick={() => openRelationship()}><Plus size={14}/> Add relationship</button></div>{relationships.length ? <div className="relationship-list">{relationships.map((relation) => <article className="relationship-card" key={relation.id}><div className="relationship-avatar">{`${relation.related_first_name[0] ?? ""}${relation.related_last_name[0] ?? relation.related_first_name[1] ?? ""}`.toUpperCase() || "?"}</div><div className="relationship-content"><div className="relationship-title"><strong>{[relation.related_first_name, relation.related_last_name].filter(Boolean).join(" ") || "Untitled profile"}</strong><span>{relation.type_name}</span></div><p>{relation.direction === "outgoing" ? "Relationship recorded from this profile" : "Relationship recorded from the other profile"}{relation.description ? ` · ${relation.description}` : ""}</p><small>{relation.date_added ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${relation.date_added}T00:00:00`)) : "Date not set"}{relation.notes ? ` · ${relation.notes}` : ""}</small></div><div className="relationship-actions"><button className="icon-button" aria-label="Edit relationship" onClick={() => openRelationship(relation)}><MoreHorizontal size={16}/></button><button className="icon-button relationship-delete" aria-label="Remove relationship" onClick={() => void removeRelationship(relation)}><Trash2 size={14}/></button></div></article>)}</div> : <div className="relationship-empty"><div className="empty-icon"><UsersRound size={18}/></div><strong>No relationships documented</strong><span>Add a profile link when there is a relationship you want to record.</span><button className="button button-secondary" onClick={() => openRelationship()}><Plus size={14}/> Add a relationship</button></div>}</section>}
    {activeTab === "Groups & Tags" && <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">04 / ORGANIZATION</span><h2>Groups & tags</h2><p>Assign manual groups and tags to this person.</p></div></div><div className="profile-tag-section"><div className="profile-tag-heading"><TagIcon size={15}/><span><strong>Tags</strong><small>Assign any number of existing tags to this person.</small></span></div>{tagLibrary.length ? <div className="profile-tag-list">{tagLibrary.map((tag) => { const checked = personTags.some((entry) => entry.id === tag.id); return <label className="profile-tag-option" key={tag.id}><input type="checkbox" checked={checked} onChange={(event) => void toggleTag(tag, event.target.checked)}/><span className="profile-tag-dot" style={{ background: tag.color }}/><span>{tag.name}</span></label>; })}</div> : <div className="profile-tag-empty">No tags exist yet. Create tags in the Tags section, then assign them here.</div>}{personTags.length > 0 && <div className="profile-tag-applied"><span>APPLIED</span><div className="characteristic-chips">{personTags.map((tag) => <span className="profile-tag-chip" style={{ borderColor: `${tag.color}66`, color: tag.color }} key={tag.id}># {tag.name}</span>)}</div></div>}</div><div className="profile-tag-section"><div className="profile-tag-heading"><UsersRound size={15}/><span><strong>Manual groups</strong><small>Membership can also be managed from each group.</small></span></div>{groupLibrary.length ? <div className="profile-tag-list">{groupLibrary.map((group) => <label className="profile-tag-option" key={group.id}><input type="checkbox" checked={personGroups.some((entry) => entry.id === group.id)} onChange={(event) => void toggleGroup(group, event.target.checked)}/><span className="profile-tag-dot" style={{ background: group.color }}/><span>{group.name}</span></label>)}</div> : <div className="profile-tag-empty">No manual groups exist yet. Create a group to organize this profile.</div>}</div></section>}
    {(activeTab === "Files & Documents" || activeTab === "Sources & Evidence") && <ProfileDocuments person={person} tab={activeTab}/>}
    {activeTab === "Social Data" && <SocialData person={person}/>}
    {activeTab === "Activity History" && <section className="profile-section"><div className="profile-section-heading"><div><span className="section-kicker">LOCAL AUDIT TRAIL</span><h2>Activity history</h2><p>Recorded changes associated with this profile.</p></div></div>{activity.length ? <div className="profile-activity-list">{activity.map((item) => <article key={item.id}><div className="profile-activity-icon"><Clock3 size={14}/></div><div><strong>{item.description}</strong><small>{item.action.replaceAll(".", " · ")}</small></div><time>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(`${item.created_at.replace(" ", "T")}Z`))}</time></article>)}</div> : <div className="characteristic-empty"><div className="empty-icon"><Clock3 size={17}/></div><strong>No profile activity recorded yet</strong><span>New profile changes and related actions will appear here.</span></div>}</section>}
    {relationshipModal && <RelationshipModal people={relationshipPeople} types={relationshipTypes} relatedPersonId={relatedPersonId} setRelatedPersonId={setRelatedPersonId} typeId={relationshipTypeId} setTypeId={setRelationshipTypeId} newType={newRelationshipType} setNewType={setNewRelationshipType} description={relationshipDescription} setDescription={setRelationshipDescription} date={relationshipDate} setDate={setRelationshipDate} notes={relationshipNotes} setNotes={setRelationshipNotes} editing={editingRelationship} onClose={() => setRelationshipModal(false)} onSubmit={submitRelationship}/>}
    {fieldModal && <CustomFieldModal label={fieldLabel} setLabel={setFieldLabel} type={fieldType} setType={setFieldType} options={fieldOptions} setOptions={setFieldOptions} onClose={() => setFieldModal(false)} onSubmit={createCustomField}/>}
  </div>;
}

function Overview({ person, items, onTab }: { person: Person; items: Characteristic[]; onTab: (tab: Tab) => void }) {
  return <div className="profile-overview"><section className="overview-main"><div className="profile-section-heading"><div><span className="section-kicker">AT A GLANCE</span><h2>Profile overview</h2><p>A concise summary of information recorded so far.</p></div></div><div className="overview-facts"><Fact icon={CalendarDays} label="Date of birth" value={formattedDate(person.date_of_birth)}/><Fact icon={BriefcaseBusiness} label="Occupation" value={person.occupation}/><Fact icon={MapPin} label="Location" value={[person.city, person.country].filter(Boolean).join(", ")}/><Fact icon={UsersRound} label="Education" value={person.education}/></div><div className="overview-notes"><div className="overview-card-heading"><FileText size={14}/><span>General notes</span></div><p>{person.notes || "No notes have been added to this profile."}</p></div><div className="overview-characteristics"><div className="overview-card-heading"><Heart size={14}/><span>Characteristics</span><button onClick={() => onTab("Characteristics")}>Manage <ChevronRight size={12}/></button></div>{items.length ? <div className="characteristic-chips">{items.slice(0, 8).map((item) => <span className="characteristic-chip" key={item.id}>{item.value}<small>{item.category}</small></span>)}</div> : <p>Add interests, skills, languages, and more to make this profile useful.</p>}</div></section><aside className="overview-side"><div className="overview-side-card"><div className="side-card-icon"><UserRound size={16}/></div><span className="section-kicker">PERSONAL DATA</span><strong>{detailKeys.filter((key) => person[key]?.trim()).length + [person.first_name, person.last_name, person.date_of_birth].filter(Boolean).length} details recorded</strong><p>Names, contact details, and other optional profile information.</p><button onClick={() => onTab("Personal Data")}>View personal data <ChevronRight size={13}/></button></div><div className="overview-side-card"><div className="side-card-icon side-green"><ShieldCheck size={16}/></div><span className="section-kicker">SOURCE STATUS</span><strong>Values are user-entered</strong><p>Source records describe provenance; they do not independently verify information.</p><button onClick={() => onTab("Sources & Evidence")}>Manage sources <ChevronRight size={13}/></button></div><div className="overview-meta"><span>PROFILE CREATED</span><strong>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${person.created_at.slice(0, 10)}T00:00:00`))}</strong><span>LAST UPDATED</span><strong>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(`${person.updated_at.slice(0, 10)}T00:00:00`))}</strong></div></aside></div>;
}

function Fact({ icon: Icon, label, value }: { icon: typeof CalendarDays; label: string; value: string }) { return <div className="overview-fact"><div><Icon size={15}/></div><span><small>{label}</small><strong>{value || "Not added"}</strong></span></div>; }

function parseOptions(raw: string) { try { const value: unknown = JSON.parse(raw); return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; } catch { return []; } }
function parseValueList(raw: string) { try { const value: unknown = JSON.parse(raw); return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; } catch { return []; } }

function CustomFieldModal({ label, setLabel, type, setType, options, setOptions, onClose, onSubmit }: { label: string; setLabel: (value: string) => void; type: CustomFieldType; setType: (value: CustomFieldType) => void; options: string; setOptions: (value: string) => void; onClose: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  return <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="person-modal custom-field-modal" onSubmit={onSubmit}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> FLEXIBLE DATA MODEL</div><h2>Add custom field</h2><p>One field definition can be used across all people.</p></div><button className="icon-button" type="button" aria-label="Close" onClick={onClose}>×</button></div><div className="form-grid"><label className="form-field"><span>Field name</span><input autoFocus value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Preferred contact time" maxLength={80} required/></label><label className="form-field"><span>Field type</span><select value={type} onChange={(event) => setType(event.target.value as CustomFieldType)}><option value="text">Text</option><option value="multiline">Multiline text</option><option value="number">Number</option><option value="date">Date</option><option value="boolean">Yes / no</option><option value="email">Email</option><option value="phone">Phone</option><option value="url">URL</option><option value="select">Single selection</option><option value="multi_select">Multiple selection</option></select></label>{(type === "select" || type === "multi_select") && <label className="form-field form-wide"><span>Options · separate with commas</span><input value={options} onChange={(event) => setOptions(event.target.value)} placeholder="Option one, Option two" required/></label>}</div><div className="modal-bottom"><span><ShieldCheck size={14}/> Definitions are stored locally</span><div><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit"><Plus size={14}/> Create field</button></div></div></form></div>;
}

function RelationshipModal({ people, types, relatedPersonId, setRelatedPersonId, typeId, setTypeId, newType, setNewType, description, setDescription, date, setDate, notes, setNotes, editing, onClose, onSubmit }: { people: Person[]; types: RelationshipType[]; relatedPersonId: string; setRelatedPersonId: (value: string) => void; typeId: string; setTypeId: (value: string) => void; newType: string; setNewType: (value: string) => void; description: string; setDescription: (value: string) => void; date: string; setDate: (value: string) => void; notes: string; setNotes: (value: string) => void; editing: RelationshipRecord | null; onClose: () => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) {
  return <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="person-modal relationship-modal" onSubmit={onSubmit}><div className="modal-top"><div><div className="eyebrow"><span className="eyebrow-line"/> PROFILE CONNECTION</div><h2>{editing ? "Edit relationship" : "Add relationship"}</h2><p>Link this person to another profile and describe how they know each other.</p></div><button className="icon-button" type="button" aria-label="Close" onClick={onClose}>×</button></div><div className="form-grid"><label className="form-field"><span>Related person</span><select value={relatedPersonId} onChange={(event) => setRelatedPersonId(event.target.value)} required><option value="">Choose a person…</option>{people.map((candidate) => <option key={candidate.id} value={candidate.id}>{displayName(candidate)}</option>)}</select></label><label className="form-field"><span>Relationship type</span><select value={typeId} onChange={(event) => setTypeId(event.target.value)} required><option value="">Choose a type…</option>{types.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}<option value="__new">Add a custom type…</option></select></label>{typeId === "__new" && <label className="form-field form-wide"><span>New relationship type</span><input value={newType} onChange={(event) => setNewType(event.target.value)} placeholder="e.g. Mentor" maxLength={60} required/></label>}<label className="form-field form-wide"><span>Description</span><input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional context" maxLength={200}/></label><label className="form-field"><span>Date added</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)}/></label><label className="form-field form-wide"><span>Notes</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes about this connection…" maxLength={2000}/></label></div><div className="modal-bottom"><span><ShieldCheck size={14}/> Relationship saved locally</span><div><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary"><Check size={14}/>{editing ? "Save changes" : "Add relationship"}</button></div></div></form></div>;
}
