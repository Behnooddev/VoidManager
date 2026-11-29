import Database from "@tauri-apps/plugin-sql";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Activity, BackupInfo, Characteristic, CustomField, CustomFieldType, GroupRecord, GroupSuggestion, ImportDuplicate, ManagedFile, PersonalDetails, Person, PersonDraft, PersonTag, PortableProfile, ProfileSource, RelationshipRecord, RelationshipType, SavedSearch, SearchHistory, SearchMatchMode, SearchScope, SocialProfile, SmartGroupRule, TagRecord } from "./types";

let connection: Promise<Database> | undefined;
export const isDesktop = isTauri();
export function database() {
  if (!isDesktop) return Promise.reject(new Error("VoidManager's SQLite database is available in the Windows desktop app."));
  connection ??= Database.load("sqlite:voidmanager.db");
  return connection;
}

export async function verifyDatabaseIntegrity() {
  const db = await database();
  const result = await db.select<{ integrity_check: string }[]>("PRAGMA integrity_check");
  return result.length === 1 && result[0].integrity_check === "ok";
}

export async function listPeople(scope: "active" | "archived" | "trash" | "favorites" | "recently-added" | "recently-updated" = "active"): Promise<Person[]> {
  const db = await database();
  if (scope === "recently-added") return db.select<Person[]>("SELECT * FROM people WHERE archived_at IS NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50");
  if (scope === "recently-updated") return db.select<Person[]>("SELECT * FROM people WHERE archived_at IS NULL AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50");
  if (scope === "archived") return db.select<Person[]>("SELECT * FROM people WHERE archived_at IS NOT NULL AND deleted_at IS NULL ORDER BY updated_at DESC");
  if (scope === "trash") return db.select<Person[]>("SELECT * FROM people WHERE deleted_at IS NOT NULL ORDER BY updated_at DESC");
  if (scope === "favorites") return db.select<Person[]>("SELECT * FROM people WHERE archived_at IS NULL AND deleted_at IS NULL AND favorite = 1 ORDER BY updated_at DESC");
  return db.select<Person[]>("SELECT * FROM people WHERE archived_at IS NULL AND deleted_at IS NULL ORDER BY updated_at DESC");
}

export async function getDashboardData() {
  const db = await database();
  const [[people], [groups], [tags], activities, [files], [completion], [smartGroups]] = await Promise.all([
    db.select<{ count: number }[]>("SELECT COUNT(*) as count FROM people WHERE archived_at IS NULL AND deleted_at IS NULL"),
    db.select<{ count: number }[]>("SELECT COUNT(*) as count FROM groups"),
    db.select<{ count: number }[]>("SELECT COUNT(*) as count FROM tags"),
    db.select<Activity[]>("SELECT * FROM activities ORDER BY created_at DESC LIMIT 6"),
    db.select<{ count: number; bytes: number }[]>("SELECT COUNT(*) AS count, COALESCE(SUM(file_size),0) AS bytes FROM managed_files"),
    db.select<{ percent: number }[]>(`SELECT COALESCE(ROUND(AVG(
      (CASE WHEN first_name<>'' THEN 1 ELSE 0 END + CASE WHEN last_name<>'' THEN 1 ELSE 0 END +
       CASE WHEN date_of_birth IS NOT NULL AND date_of_birth<>'' THEN 1 ELSE 0 END + CASE WHEN occupation<>'' THEN 1 ELSE 0 END +
       CASE WHEN city<>'' THEN 1 ELSE 0 END + CASE WHEN phone_numbers<>'' THEN 1 ELSE 0 END +
       CASE WHEN email_addresses<>'' THEN 1 ELSE 0 END + CASE WHEN country<>'' THEN 1 ELSE 0 END) / 8.0
    ) * 100),0) AS percent FROM people WHERE archived_at IS NULL AND deleted_at IS NULL`),
    db.select<{ count: number }[]>("SELECT COUNT(*) AS count FROM groups WHERE group_type='smart'"),
  ]);
  return { people: people?.count ?? 0, groups: groups?.count ?? 0, smartGroups: smartGroups?.count ?? 0, tags: tags?.count ?? 0, activities, files: files?.count ?? 0, storageBytes: files?.bytes ?? 0, completion: completion?.percent ?? 0 };
}

export async function listPortablePeople(includeArchived = false) {
  const db = await database();
  return db.select<Person[]>(`SELECT * FROM people WHERE deleted_at IS NULL ${includeArchived ? "" : "AND archived_at IS NULL"} ORDER BY last_name COLLATE NOCASE,first_name COLLATE NOCASE`);
}

function duplicateKey(profile: PortableProfile) {
  const nationalId = String(profile.national_id ?? "").trim().toLocaleLowerCase();
  if (nationalId) return `id:${nationalId}`;
  const email = String(profile.email_addresses ?? "").split(/[\n,;]+/).map((value) => value.trim().toLocaleLowerCase()).find(Boolean);
  if (email) return `email:${email}`;
  const first = String(profile.first_name ?? "").trim().toLocaleLowerCase(); const last = String(profile.last_name ?? "").trim().toLocaleLowerCase(); const birth = String(profile.date_of_birth ?? "").trim();
  return first || last ? `name:${first}|${last}|${birth}` : "";
}

export async function previewImportDuplicates(profiles: PortableProfile[]): Promise<ImportDuplicate[]> {
  const existing = await listPortablePeople(true);
  const keys = new Map<string, string>();
  for (const person of existing) { const key = duplicateKey(person); if (key) keys.set(key, displayName(person)); }
  return profiles.map((profile, index) => {
    const key = duplicateKey(profile); const matched = key ? keys.get(key) : undefined;
    if (key && !matched) keys.set(key, [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Untitled profile");
    const reason = key.startsWith("id:") ? "National ID" : key.startsWith("email:") ? "Email" : "Name and date of birth";
    return { index, duplicate: Boolean(matched), matched_name: matched ?? "", reason };
  });
}

export async function importPortableProfiles(profiles: PortableProfile[]) {
  const db = await database();
  const previews = await previewImportDuplicates(profiles);
  let imported = 0; const skipped = previews.filter((item) => item.duplicate).length;
  await db.execute("BEGIN IMMEDIATE");
  try {
    for (const preview of previews) {
      if (preview.duplicate) continue;
      const profile = profiles[preview.index];
      const first = String(profile.first_name ?? "").trim(); const last = String(profile.last_name ?? "").trim();
      if (!first && !last) continue;
      const id = crypto.randomUUID();
      await db.execute(`INSERT INTO people (id,first_name,middle_name,last_name,nickname,date_of_birth,occupation,place_of_birth,gender,father_name,mother_name,phone_numbers,email_addresses,national_id,address,city,country,education,workplace,blood_group,marital_status,relationship_status,website,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`, [id, first, String(profile.middle_name ?? "").trim(), last, String(profile.nickname ?? "").trim(), profile.date_of_birth || null, String(profile.occupation ?? "").trim(), String(profile.place_of_birth ?? "").trim(), String(profile.gender ?? "").trim(), String(profile.father_name ?? "").trim(), String(profile.mother_name ?? "").trim(), String(profile.phone_numbers ?? "").trim(), String(profile.email_addresses ?? "").trim(), String(profile.national_id ?? "").trim(), String(profile.address ?? "").trim(), String(profile.city ?? "").trim(), String(profile.country ?? "").trim(), String(profile.education ?? "").trim(), String(profile.workplace ?? "").trim(), String(profile.blood_group ?? "").trim(), String(profile.marital_status ?? "").trim(), String(profile.relationship_status ?? "").trim(), String(profile.website ?? "").trim(), String(profile.notes ?? "").trim()]);
      for (const item of profile.characteristics ?? []) if (item.category.trim() && item.value.trim()) await db.execute("INSERT INTO characteristics (id,person_id,category,value) VALUES ($1,$2,$3,$4)", [crypto.randomUUID(), id, item.category.trim().slice(0, 80), item.value.trim().slice(0, 500)]);
      for (const tag of profile.tags ?? []) {
        const name = String(tag.name ?? "").trim().slice(0, 80); if (!name) continue;
        const found = await db.select<{ id: string }[]>("SELECT id FROM tags WHERE name=$1 COLLATE NOCASE", [name]); const tagId = found[0]?.id ?? crypto.randomUUID();
        if (!found.length) await db.execute("INSERT INTO tags (id,name,color) VALUES ($1,$2,$3)", [tagId, name, tag.color ?? "#8c957c"]);
        await db.execute("INSERT OR IGNORE INTO person_tags (person_id,tag_id) VALUES ($1,$2)", [id, tagId]);
      }
      await db.execute("INSERT INTO activities (id,action,entity_type,entity_id,description) VALUES ($1,'person.imported','person',$2,$3)", [crypto.randomUUID(), id, `Imported ${[first,last].filter(Boolean).join(" ") || "profile"}`]);
      imported++;
    }
    await db.execute("COMMIT");
    return { imported, skipped };
  } catch (error) { await db.execute("ROLLBACK"); throw error; }
}

export async function exportPortableProfiles(ids: string[], includeCharacteristics: boolean, includeTags: boolean) {
  const db = await database();
  const people = ids.length ? await db.select<Person[]>(`SELECT * FROM people WHERE id IN (${ids.map((_, index) => `$${index + 1}`).join(",")}) ORDER BY last_name COLLATE NOCASE,first_name COLLATE NOCASE`, ids) : [];
  const profiles: PortableProfile[] = [];
  for (const person of people) {
    const item: PortableProfile = { ...person };
    if (includeCharacteristics) item.characteristics = (await listCharacteristics(person.id)).map(({ category, value }) => ({ category, value }));
    if (includeTags) item.tags = await db.select<{ name: string; color: string }[]>("SELECT t.name,t.color FROM person_tags pt JOIN tags t ON t.id=pt.tag_id WHERE pt.person_id=$1 ORDER BY t.name COLLATE NOCASE", [person.id]);
    profiles.push(item);
  }
  return { format: "voidmanager.people", version: 1, exported_at: new Date().toISOString(), profiles };
}

const backupTables = ["people", "groups", "tags", "characteristics", "custom_field_definitions", "custom_field_values", "group_members", "person_tags", "relationship_types", "relationships", "search_history", "saved_searches", "sources", "managed_files", "social_profiles", "smart_group_rules", "activities"] as const;
const restoreDeleteOrder = [...backupTables].reverse();
const restoreInsertOrder = backupTables;
const backupColumns: Record<(typeof backupTables)[number], Set<string>> = {
  people: new Set(["id","first_name","middle_name","last_name","nickname","date_of_birth","occupation","city","notes","favorite","archived_at","deleted_at","created_at","updated_at","place_of_birth","gender","father_name","mother_name","phone_numbers","email_addresses","national_id","address","country","education","workplace","blood_group","marital_status","relationship_status","website"]),
  groups: new Set(["id","name","description","group_type","color","created_at","icon","cover_image","rule_logic"]), tags: new Set(["id","name","color","created_at"]),
  characteristics: new Set(["id","person_id","category","value","created_at","updated_at"]),
  custom_field_definitions: new Set(["id","label","section_key","field_type","options_json","position","created_at","updated_at"]), custom_field_values: new Set(["person_id","field_id","value","updated_at"]),
  group_members: new Set(["group_id","person_id"]), person_tags: new Set(["person_id","tag_id"]), relationship_types: new Set(["id","name","created_at"]),
  relationships: new Set(["id","person_id","related_person_id","relationship_type_id","description","date_added","notes","created_at","updated_at"]),
  search_history: new Set(["id","query","match_mode","scope","created_at"]), saved_searches: new Set(["id","name","query","match_mode","scope","created_at","updated_at"]),
  sources: new Set(["id","person_id","field_key","source_name","source_type","description","collected_date","notes","created_at","updated_at"]),
  managed_files: new Set(["id","person_id","source_id","field_key","storage_name","original_name","media_type","file_size","description","created_at"]),
  social_profiles: new Set(["id","person_id","platform","username","profile_url","display_name","associated_email","source_id","notes","created_at","updated_at"]),
  smart_group_rules: new Set(["id","group_id","field_key","operator","value","value_to","position","created_at"]),
  activities: new Set(["id","action","entity_type","entity_id","description","created_at"]),
};
export type DatabaseSnapshot = { format: "voidmanager.backup"; version: 1; schema_version: 9; created_at: string; tables: Record<string, Record<string, unknown>[]> };
export type PortableWorkspace = { format: "voidmanager.workspace"; version: 1; exported_at: string; snapshot: DatabaseSnapshot; files: { storage_name: string; base64: string; size: number }[] };

export async function createDatabaseSnapshot(): Promise<DatabaseSnapshot> {
  const db = await database(); const tables: Record<string, Record<string, unknown>[]> = {};
  for (const table of backupTables) tables[table] = await db.select<Record<string, unknown>[]>(`SELECT * FROM ${table}`);
  return { format: "voidmanager.backup", version: 1, schema_version: 9, created_at: new Date().toISOString(), tables };
}

function encodeBase64(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  return btoa(binary);
}

export async function exportPortableWorkspace(): Promise<PortableWorkspace> {
  const snapshot = await createDatabaseSnapshot();
  const storageNames = backupFileNames(snapshot);
  const fileMetadata = new Map(snapshot.tables.managed_files.map((row) => [String(row.storage_name), row]));
  const files: PortableWorkspace["files"] = [];
  let totalBytes = 0;
  for (const storage_name of storageNames) {
    const raw = new Uint8Array(await invoke<number[]>("read_managed_file", { storageName: storage_name }));
    totalBytes += raw.byteLength;
    if (raw.byteLength > 25 * 1024 * 1024 || totalBytes > 100 * 1024 * 1024) throw new Error("Workspace export is limited to 25 MB per file and 100 MB of attachments in total.");
    const metadata = fileMetadata.get(storage_name);
    if (metadata && Number(metadata.file_size) !== raw.byteLength) throw new Error(`Attachment size does not match its database record: ${String(metadata.original_name ?? storage_name)}.`);
    files.push({ storage_name, size: raw.byteLength, base64: encodeBase64(raw) });
  }
  return { format: "voidmanager.workspace", version: 1, exported_at: new Date().toISOString(), snapshot, files };
}

export async function importPortableWorkspace(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("This workspace file is invalid.");
  const workspace = value as Partial<PortableWorkspace>;
  const snapshot = workspace.snapshot;
  if (workspace.format !== "voidmanager.workspace" || workspace.version !== 1 || !snapshot || !Array.isArray(workspace.files)) throw new Error("This is not a supported full-workspace JSON file.");
  if (snapshot.format !== "voidmanager.backup" || snapshot.version !== 1 || snapshot.schema_version !== 9 || !snapshot.tables || !Array.isArray(snapshot.tables.managed_files)) throw new Error("This workspace file has an incompatible database schema.");
  for (const table of backupTables) if (!Array.isArray(snapshot.tables[table])) throw new Error(`The workspace file is missing the ${table} table.`);
  if (workspace.files.length !== snapshot.tables.managed_files.length) throw new Error("The workspace file does not contain all managed attachments.");
  const contents = new Map<string, PortableWorkspace["files"][number]>(); let totalBytes = 0;
  for (const file of workspace.files) {
    if (!file || typeof file.storage_name !== "string" || typeof file.base64 !== "string" || !Number.isSafeInteger(file.size) || file.size < 0 || file.size > 25 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64) || contents.has(file.storage_name)) throw new Error("The workspace file contains an invalid attachment entry.");
    if (Math.floor(file.base64.length * 3 / 4) - (file.base64.endsWith("==") ? 2 : file.base64.endsWith("=") ? 1 : 0) !== file.size) throw new Error("An attachment size does not match its data.");
    totalBytes += file.size; if (totalBytes > 100 * 1024 * 1024) throw new Error("Workspace import is limited to 100 MB of attachments.");
    contents.set(file.storage_name, file);
  }
  const restored = structuredClone(snapshot);
  const remapped = new Map<string, string>();
  for (const row of restored.tables.managed_files) {
    const oldName = String(row.storage_name ?? "");
    const content = contents.get(oldName);
    if (!content) throw new Error("A managed attachment is missing from the workspace file.");
    if (typeof row.file_size !== "number" || !Number.isSafeInteger(row.file_size) || row.file_size !== content.size) throw new Error(`Attachment metadata does not match the data for ${String(row.original_name ?? oldName)}.`);
    const newName = `import-${crypto.randomUUID()}.bin`;
    remapped.set(oldName, newName); row.storage_name = newName;
  }
  const current = await createDatabaseSnapshot(); await createLocalBackup(current);
  const copied: string[] = [];
  try {
    for (const [oldName, newName] of remapped) {
      const entry = contents.get(oldName)!;
      await invoke("import_managed_file", { storageName: newName, base64Data: entry.base64 }); copied.push(newName);
    }
    await restoreDatabaseSnapshot(restored);
    return { people: restored.tables.people.length, attachments: copied.length };
  } catch (error) {
    for (const storage_name of copied) await invoke("delete_managed_file", { storageName: storage_name }).catch(() => undefined);
    throw error;
  }
}

export async function restoreDatabaseSnapshot(snapshot: DatabaseSnapshot) {
  if (snapshot.format !== "voidmanager.backup" || snapshot.version !== 1 || snapshot.schema_version !== 9) throw new Error("This backup was created with an incompatible VoidManager database version.");
  for (const table of backupTables) if (!Array.isArray(snapshot.tables[table])) throw new Error(`The backup is missing the ${table} table.`);
  const db = await database(); await db.execute("BEGIN IMMEDIATE");
  try {
    for (const table of restoreDeleteOrder) await db.execute(`DELETE FROM ${table}`);
    for (const table of restoreInsertOrder) {
      for (const row of snapshot.tables[table]) {
        const columns = Object.keys(row);
        if (!columns.length || columns.some((column) => !backupColumns[table].has(column))) throw new Error(`The backup contains an invalid ${table} row.`);
        const values = columns.map((column) => row[column]);
        if (values.some((value) => value !== null && typeof value !== "string" && typeof value !== "number")) throw new Error(`The backup contains an invalid value in ${table}.`);
        await db.execute(`INSERT INTO ${table} (${columns.join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")})`, values as (string | number | null)[]);
      }
    }
    await db.execute("COMMIT");
  } catch (error) { await db.execute("ROLLBACK"); throw error; }
}

export function backupFileNames(snapshot: DatabaseSnapshot) {
  return snapshot.tables.managed_files.map((row) => String(row.storage_name ?? ""));
}

export async function createLocalBackup(snapshot: DatabaseSnapshot) {
  const storageNames = backupFileNames(snapshot);
  return invoke<BackupInfo>("create_backup", { snapshotJson: JSON.stringify(snapshot), storageNames });
}

export async function listLocalBackups() { return invoke<BackupInfo[]>("list_backups"); }
export async function readLocalBackup(id: string) { return invoke<string>("read_backup", { backupId: id }); }
export async function restoreLocalBackupFiles(id: string, storageNames: string[]) { return invoke<string[]>("restore_backup_files", { backupId: id, storageNames }); }
export async function deleteLocalBackup(id: string) { return invoke<void>("delete_backup", { backupId: id }); }

export async function listActivity(filter = "all", query = "") {
  const db = await database();
  const typeCondition = filter === "all" ? "1=1" : "entity_type=$1";
  const queryCondition = query.trim() ? `${typeCondition} AND description LIKE $${filter === "all" ? 1 : 2} ESCAPE '\\' COLLATE NOCASE` : typeCondition;
  const search = `%${query.trim().replace(/[\\%_]/g, "\\$&")}%`;
  return db.select<Activity[]>(`SELECT * FROM activities WHERE ${queryCondition} ORDER BY created_at DESC LIMIT 250`, query.trim() ? (filter === "all" ? [search] : [filter, search]) : (filter === "all" ? [] : [filter]));
}

export async function listPersonActivity(personId: string) {
  const db = await database();
  return db.select<Activity[]>("SELECT * FROM activities WHERE entity_id=$1 ORDER BY created_at DESC LIMIT 250", [personId]);
}

export async function listTags() {
  const db = await database();
  return db.select<TagRecord[]>(
    `SELECT t.id, t.name, t.color, t.created_at, COUNT(pt.person_id) AS people_count
     FROM tags t LEFT JOIN person_tags pt ON pt.tag_id=t.id
     GROUP BY t.id ORDER BY t.name COLLATE NOCASE`,
  );
}

export async function listPersonTags(personId: string) {
  const db = await database();
  return db.select<PersonTag[]>(
    `SELECT t.id, t.name, t.color FROM tags t
     JOIN person_tags pt ON pt.tag_id=t.id WHERE pt.person_id=$1
     ORDER BY t.name COLLATE NOCASE`, [personId],
  );
}

export async function saveTag(name: string, color: string, existingId?: string) {
  const db = await database();
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter a name for this tag.");
  if (existingId) {
    await db.execute("UPDATE tags SET name=$1, color=$2 WHERE id=$3", [normalizedName, color, existingId]);
    await logActivity("tag.updated", existingId, `Updated tag “${normalizedName}”`, "tag");
  } else {
    const id = crypto.randomUUID();
    await db.execute("INSERT INTO tags (id, name, color) VALUES ($1,$2,$3)", [id, normalizedName, color]);
    await logActivity("tag.created", id, `Created tag “${normalizedName}”`, "tag");
  }
}

export async function deleteTag(tag: TagRecord) {
  const db = await database();
  await db.execute("DELETE FROM tags WHERE id=$1", [tag.id]);
  await logActivity("tag.deleted", tag.id, `Deleted tag “${tag.name}”`, "tag");
}

export async function setPersonTag(person: Person, tag: PersonTag, assigned: boolean) {
  const db = await database();
  if (assigned) await db.execute("INSERT OR IGNORE INTO person_tags (person_id, tag_id) VALUES ($1,$2)", [person.id, tag.id]);
  else await db.execute("DELETE FROM person_tags WHERE person_id=$1 AND tag_id=$2", [person.id, tag.id]);
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  await logActivity(assigned ? "tag.assigned" : "tag.unassigned", person.id, `${assigned ? "Added" : "Removed"} tag “${tag.name}” ${assigned ? "to" : "from"} ${displayName(person)}`, "tag");
}

export async function listGroups(type?: GroupRecord["group_type"]) {
  const db = await database();
  const base = `SELECT g.*, COUNT(CASE WHEN p.deleted_at IS NULL THEN p.id END) AS member_count
    FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id
    LEFT JOIN people p ON p.id=gm.person_id`;
  const where = type ? " WHERE g.group_type=$1" : "";
  const groups = await db.select<GroupRecord[]>(`${base}${where} GROUP BY g.id ORDER BY g.name COLLATE NOCASE`, type ? [type] : undefined);
  return Promise.all(groups.map(async (group) => group.group_type === "smart" ? { ...group, member_count: (await listSmartGroupMembers(group.id)).length } : group));
}

export async function listGroupMembers(groupId: string) {
  const db = await database();
  return db.select<Person[]>(
    `SELECT p.* FROM people p JOIN group_members gm ON gm.person_id=p.id
     WHERE gm.group_id=$1 AND p.archived_at IS NULL AND p.deleted_at IS NULL ORDER BY p.last_name COLLATE NOCASE,p.first_name COLLATE NOCASE`,
    [groupId],
  );
}

export async function listPersonGroups(personId: string) {
  const db = await database();
  return db.select<GroupRecord[]>(
    `SELECT g.*, COUNT(DISTINCT gm2.person_id) AS member_count FROM groups g
     JOIN group_members gm ON gm.group_id=g.id LEFT JOIN group_members gm2 ON gm2.group_id=g.id
     WHERE gm.person_id=$1 AND g.group_type='manual' GROUP BY g.id ORDER BY g.name COLLATE NOCASE`, [personId],
  );
}

const smartTextFields: Record<string, string> = {
  first_name: "p.first_name", middle_name: "p.middle_name", last_name: "p.last_name", nickname: "p.nickname",
  occupation: "p.occupation", city: "p.city", country: "p.country", education: "p.education", workplace: "p.workplace",
  gender: "p.gender", place_of_birth: "p.place_of_birth", blood_group: "p.blood_group", marital_status: "p.marital_status",
  relationship_status: "p.relationship_status", national_id: "p.national_id", website: "p.website", date_of_birth: "p.date_of_birth",
  created_at: "p.created_at",
};
const smartOperators = new Set<SmartGroupRule["operator"]>(["contains", "equals", "starts_with", "is_empty", "is_not_empty", "before", "after", "between"]);

function smartCondition(rule: SmartGroupRule, params: (string | number | null)[]) {
  if (!smartOperators.has(rule.operator)) throw new Error("Unsupported smart group operator.");
  const op = rule.operator;
  if (op === "before" || op === "after" || op === "between") {
    if (rule.field_key !== "date_of_birth" && rule.field_key !== "created_at") throw new Error("Date rules are supported for date of birth and profile creation only.");
    if (!rule.value || (op === "between" && !rule.value_to)) throw new Error("Choose dates for this smart group rule.");
    if (op === "before" || op === "after") { params.push(rule.value); return `${smartTextFields[rule.field_key]} ${op === "before" ? "<" : ">"} $${params.length}`; }
    params.push(rule.value, rule.value_to); return `${smartTextFields[rule.field_key]} BETWEEN $${params.length - 1} AND $${params.length}`;
  }
  const predicate = (column: string) => {
    if (op === "is_empty") return `TRIM(COALESCE(${column},''))=''`;
    if (op === "is_not_empty") return `TRIM(COALESCE(${column},''))<>''`;
    if (!rule.value.trim()) throw new Error("Enter a value for each smart group rule.");
    const escaped = rule.value.trim().replace(/[\\%_]/g, "\\$&");
    params.push(op === "contains" ? `%${escaped}%` : op === "starts_with" ? `${escaped}%` : rule.value.trim());
    if (op === "equals") return `LOWER(COALESCE(${column},''))=LOWER($${params.length})`;
    return `COALESCE(${column},'') LIKE $${params.length} ESCAPE '\\' COLLATE NOCASE`;
  };
  if (rule.field_key === "tag") {
    if (op === "is_empty") return "NOT EXISTS (SELECT 1 FROM person_tags pt WHERE pt.person_id=p.id)";
    if (op === "is_not_empty") return "EXISTS (SELECT 1 FROM person_tags pt WHERE pt.person_id=p.id)";
    return `EXISTS (SELECT 1 FROM person_tags pt JOIN tags t ON t.id=pt.tag_id WHERE pt.person_id=p.id AND ${predicate("t.name")})`;
  }
  if (rule.field_key === "characteristic") {
    if (op === "is_empty") return "NOT EXISTS (SELECT 1 FROM characteristics c WHERE c.person_id=p.id)";
    if (op === "is_not_empty") return "EXISTS (SELECT 1 FROM characteristics c WHERE c.person_id=p.id)";
    return `EXISTS (SELECT 1 FROM characteristics c WHERE c.person_id=p.id AND ${predicate("c.value")})`;
  }
  if (rule.field_key === "relationship") {
    if (op === "is_empty") return "NOT EXISTS (SELECT 1 FROM relationships r WHERE r.person_id=p.id OR r.related_person_id=p.id)";
    if (op === "is_not_empty") return "EXISTS (SELECT 1 FROM relationships r WHERE r.person_id=p.id OR r.related_person_id=p.id)";
    return `EXISTS (SELECT 1 FROM relationships r JOIN relationship_types rt ON rt.id=r.relationship_type_id WHERE (r.person_id=p.id OR r.related_person_id=p.id) AND ${predicate("rt.name")})`;
  }
  if (rule.field_key.startsWith("custom:")) {
    const fieldId = rule.field_key.slice("custom:".length);
    if (!/^[a-z0-9-]{16,64}$/i.test(fieldId)) throw new Error("Invalid custom field rule.");
    params.push(fieldId); const fieldParam = params.length;
    if (op === "is_empty") return `NOT EXISTS (SELECT 1 FROM custom_field_values v WHERE v.person_id=p.id AND v.field_id=$${fieldParam} AND TRIM(v.value)<>'')`;
    if (op === "is_not_empty") return `EXISTS (SELECT 1 FROM custom_field_values v WHERE v.person_id=p.id AND v.field_id=$${fieldParam} AND TRIM(v.value)<>'')`;
    return `EXISTS (SELECT 1 FROM custom_field_values v WHERE v.person_id=p.id AND v.field_id=$${fieldParam} AND ${predicate("v.value")})`;
  }
  const column = smartTextFields[rule.field_key];
  if (!column) throw new Error("Choose a supported profile field for the smart group rule.");
  return predicate(column);
}

export async function listCustomFieldDefinitions() {
  const db = await database();
  return db.select<{ id: string; label: string }[]>("SELECT id,label FROM custom_field_definitions ORDER BY label COLLATE NOCASE");
}

export async function listSmartGroupRules(groupId: string) {
  const db = await database();
  const [group] = await db.select<{ rule_logic: "AND" | "OR" }[]>("SELECT rule_logic FROM groups WHERE id=$1 AND group_type='smart'", [groupId]);
  const rules = await db.select<SmartGroupRule[]>("SELECT field_key,operator,value,value_to FROM smart_group_rules WHERE group_id=$1 ORDER BY position", [groupId]);
  return { logic: group?.rule_logic ?? "AND", rules };
}

export async function listSmartGroupMembers(groupId: string) {
  const group = await listSmartGroupRules(groupId);
  if (!group.rules.length) return [] as Person[];
  const params: (string | number | null)[] = [];
  const conditions = group.rules.map((rule) => smartCondition(rule, params));
  const db = await database();
  return db.select<Person[]>(`SELECT DISTINCT p.* FROM people p WHERE p.archived_at IS NULL AND p.deleted_at IS NULL AND (${conditions.join(group.logic === "OR" ? " OR " : " AND ")}) ORDER BY p.last_name COLLATE NOCASE,p.first_name COLLATE NOCASE`, params);
}

export async function saveSmartGroup(name: string, description: string, color: string, icon: string, logic: "AND" | "OR", rules: SmartGroupRule[], existingId?: string) {
  const db = await database(); const normalized = name.trim();
  if (!normalized) throw new Error("Enter a name for this group.");
  if (!rules.length || rules.length > 10) throw new Error("Add between one and ten rules to a smart group.");
  if (logic !== "AND" && logic !== "OR") throw new Error("Choose how smart group rules should match.");
  for (const rule of rules) smartCondition(rule, []);
  const id = existingId ?? crypto.randomUUID();
  if (existingId) await db.execute("UPDATE groups SET name=$1,description=$2,color=$3,icon=$4,group_type='smart',rule_logic=$5 WHERE id=$6", [normalized, description.trim(), color, icon, logic, existingId]);
  else await db.execute("INSERT INTO groups (id,name,description,group_type,color,icon,rule_logic) VALUES ($1,$2,$3,'smart',$4,$5,$6)", [id, normalized, description.trim(), color, icon, logic]);
  await db.execute("DELETE FROM smart_group_rules WHERE group_id=$1", [id]);
  for (const [position, rule] of rules.entries()) await db.execute("INSERT INTO smart_group_rules (id,group_id,field_key,operator,value,value_to,position) VALUES ($1,$2,$3,$4,$5,$6,$7)", [crypto.randomUUID(), id, rule.field_key, rule.operator, rule.value, rule.value_to, position]);
  await logActivity(existingId ? "group.updated" : "group.created", id, `${existingId ? "Updated" : "Created"} smart group “${normalized}”`, "group");
}

export async function listSuggestedGroups(): Promise<GroupSuggestion[]> {
  const db = await database();
  const people = await listPeople("active");
  const personById = new Map(people.map((person) => [person.id, person]));
  const buckets = new Map<string, { name: string; reason: string; category: string; ids: Set<string> }>();
  const add = (category: string, label: string, reason: string, personId: string) => {
    const key = `${category}:${label.trim().toLocaleLowerCase()}`;
    if (!label.trim()) return;
    const bucket = buckets.get(key) ?? { name: `${category}: ${label.trim()}`, reason, category, ids: new Set<string>() };
    bucket.ids.add(personId); buckets.set(key, bucket);
  };
  for (const person of people) {
    add("Occupation", person.occupation, `These profiles share the occupation “${person.occupation}”.`, person.id);
    add("City", person.city, `These profiles list ${person.city} as their city.`, person.id);
    if (person.date_of_birth && /^\d{4}/.test(person.date_of_birth)) { const decade = Math.floor(Number(person.date_of_birth.slice(0, 4)) / 10) * 10; add("Birth decade", `${decade}s`, `These profiles were born in the ${decade}s.`, person.id); }
  }
  const [tagLinks, characteristics] = await Promise.all([
    db.select<{ person_id: string; name: string }[]>("SELECT pt.person_id,t.name FROM person_tags pt JOIN tags t ON t.id=pt.tag_id JOIN people p ON p.id=pt.person_id WHERE p.archived_at IS NULL AND p.deleted_at IS NULL"),
    db.select<{ person_id: string; category: string; value: string }[]>("SELECT c.person_id,c.category,c.value FROM characteristics c JOIN people p ON p.id=c.person_id WHERE p.archived_at IS NULL AND p.deleted_at IS NULL"),
  ]);
  for (const item of tagLinks) add("Tag", item.name, `These profiles share the “${item.name}” tag.`, item.person_id);
  for (const item of characteristics) add(item.category, item.value, `These profiles share the ${item.category.toLocaleLowerCase()} “${item.value}”.`, item.person_id);
  return [...buckets.entries()].map(([id, bucket]) => ({ id, name: bucket.name, reason: bucket.reason, category: bucket.category, people: [...bucket.ids].map((personId) => personById.get(personId)).filter((person): person is Person => Boolean(person)) }))
    .filter((suggestion) => suggestion.people.length >= 2)
    .sort((a, b) => b.people.length - a.people.length || a.name.localeCompare(b.name))
    .slice(0, 24);
}

export async function createGroupFromSuggestion(suggestion: GroupSuggestion) {
  const db = await database();
  const existing = await db.select<{ id: string }[]>("SELECT id FROM groups WHERE name=$1 COLLATE NOCASE", [suggestion.name]);
  if (existing.length) throw new Error(`A group named “${suggestion.name}” already exists. Rename it before using this suggestion.`);
  const id = crypto.randomUUID();
  await db.execute("BEGIN IMMEDIATE");
  try {
    await db.execute("INSERT INTO groups (id,name,description,group_type,color,icon) VALUES ($1,$2,$3,'manual','#8ba178','users')", [id, suggestion.name, suggestion.reason]);
    for (const person of suggestion.people) await db.execute("INSERT INTO group_members (group_id,person_id) VALUES ($1,$2)", [id, person.id]);
    await db.execute("INSERT INTO activities (id,action,entity_type,entity_id,description) VALUES ($1,$2,$3,$4,$5)", [crypto.randomUUID(), "group.suggestion.accepted", "group", id, `Created “${suggestion.name}” from a local group suggestion`]);
    await db.execute("COMMIT");
    return id;
  } catch (error) { await db.execute("ROLLBACK"); throw error; }
}

export async function saveGroup(name: string, description: string, color: string, icon: string, existingId?: string) {
  const db = await database();
  const normalized = name.trim();
  if (!normalized) throw new Error("Enter a name for this group.");
  if (existingId) {
    await db.execute("UPDATE groups SET name=$1, description=$2, color=$3, icon=$4 WHERE id=$5", [normalized, description.trim(), color, icon, existingId]);
    await logActivity("group.updated", existingId, `Updated group “${normalized}”`, "group");
  } else {
    const id = crypto.randomUUID();
    await db.execute("INSERT INTO groups (id,name,description,group_type,color,icon) VALUES ($1,$2,$3,'manual',$4,$5)", [id, normalized, description.trim(), color, icon]);
    await logActivity("group.created", id, `Created group “${normalized}”`, "group");
  }
}

export async function deleteGroup(group: GroupRecord) {
  const db = await database();
  await db.execute("DELETE FROM groups WHERE id=$1", [group.id]);
  await logActivity("group.deleted", group.id, `Deleted group “${group.name}”`, "group");
}

export async function setGroupMember(group: GroupRecord, person: Person, assigned: boolean) {
  const db = await database();
  if (assigned) await db.execute("INSERT OR IGNORE INTO group_members (group_id,person_id) VALUES ($1,$2)", [group.id, person.id]);
  else await db.execute("DELETE FROM group_members WHERE group_id=$1 AND person_id=$2", [group.id, person.id]);
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  await logActivity(assigned ? "group.member.added" : "group.member.removed", person.id, `${assigned ? "Added" : "Removed"} ${displayName(person)} ${assigned ? "to" : "from"} “${group.name}”`, "group");
}

export async function listRelationshipTypes() {
  const db = await database();
  return db.select<RelationshipType[]>("SELECT id,name FROM relationship_types ORDER BY name COLLATE NOCASE");
}

export async function addRelationshipType(name: string) {
  const db = await database();
  const normalized = name.trim();
  if (!normalized) throw new Error("Enter a relationship type.");
  const id = crypto.randomUUID();
  await db.execute("INSERT INTO relationship_types (id,name) VALUES ($1,$2)", [id, normalized]);
  await logActivity("relationship_type.created", id, `Created relationship type “${normalized}”`, "relationship_type");
  return { id, name: normalized };
}

export async function listRelationships(personId: string) {
  const db = await database();
  return db.select<RelationshipRecord[]>(
    `SELECT r.*, rt.name AS type_name,
       CASE WHEN r.person_id=$1 THEN p2.first_name ELSE p1.first_name END AS related_first_name,
       CASE WHEN r.person_id=$1 THEN p2.last_name ELSE p1.last_name END AS related_last_name,
       CASE WHEN r.person_id=$1 THEN p2.nickname ELSE p1.nickname END AS related_nickname,
       CASE WHEN r.person_id=$1 THEN 'outgoing' ELSE 'incoming' END AS direction
     FROM relationships r
     JOIN relationship_types rt ON rt.id=r.relationship_type_id
     JOIN people p1 ON p1.id=r.person_id
     JOIN people p2 ON p2.id=r.related_person_id
     WHERE r.person_id=$1 OR r.related_person_id=$1
     ORDER BY r.date_added DESC, related_last_name COLLATE NOCASE`,
    [personId],
  );
}

export async function saveRelationship(person: Person, relatedPersonId: string, relationshipTypeId: string, description: string, dateAdded: string, notes: string, existing?: RelationshipRecord) {
  const db = await database();
  if (existing) {
    const personId = existing.direction === "incoming" ? relatedPersonId : person.id;
    const otherId = existing.direction === "incoming" ? person.id : relatedPersonId;
    await db.execute("UPDATE relationships SET person_id=$1, related_person_id=$2, relationship_type_id=$3, description=$4, date_added=$5, notes=$6, updated_at=CURRENT_TIMESTAMP WHERE id=$7", [personId, otherId, relationshipTypeId, description.trim(), dateAdded, notes.trim(), existing.id]);
  } else {
    await db.execute("INSERT INTO relationships (id,person_id,related_person_id,relationship_type_id,description,date_added,notes) VALUES ($1,$2,$3,$4,$5,$6,$7)", [crypto.randomUUID(), person.id, relatedPersonId, relationshipTypeId, description.trim(), dateAdded, notes.trim()]);
  }
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1 OR id=$2", [person.id, relatedPersonId]);
  await logActivity(existing ? "relationship.updated" : "relationship.created", person.id, `${existing ? "Updated" : "Added"} a relationship for ${displayName(person)}`, "relationship");
}

export async function deleteRelationship(person: Person, relation: RelationshipRecord) {
  const db = await database();
  await db.execute("DELETE FROM relationships WHERE id=$1", [relation.id]);
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1 OR id=$2", [relation.person_id, relation.related_person_id]);
  await logActivity("relationship.deleted", person.id, `Removed the ${relation.type_name.toLocaleLowerCase()} relationship from ${displayName(person)}`, "relationship");
}

export async function searchPeople(query: string, mode: SearchMatchMode, scope: SearchScope, includeArchived = false) {
  const db = await database();
  const safePattern = query.trim().replace(/[\\%_]/g, "\\$&");
  const value = mode === "exact" ? query.trim() : `%${safePattern}%`;
  const match = (column: string) => mode === "exact"
    ? `LOWER(COALESCE(${column},''))=LOWER($1)`
    : `COALESCE(${column},'') LIKE $1 ESCAPE '\\' COLLATE NOCASE`;
  const personal = ["p.first_name", "p.middle_name", "p.last_name", "p.nickname", "p.date_of_birth", "p.place_of_birth", "p.gender", "p.father_name", "p.mother_name", "p.phone_numbers", "p.email_addresses", "p.national_id", "p.address", "p.city", "p.country", "p.occupation", "p.education", "p.workplace", "p.blood_group", "p.marital_status", "p.relationship_status", "p.website", "p.notes"];
  const conditions: string[] = [];
  if (scope === "all" || scope === "personal") conditions.push(`(${personal.map(match).join(" OR ")})`);
  if (scope === "all" || scope === "characteristics") conditions.push(`EXISTS (SELECT 1 FROM characteristics c WHERE c.person_id=p.id AND (${match("c.category")} OR ${match("c.value")}))`);
  if (scope === "all" || scope === "custom_fields") conditions.push(`EXISTS (SELECT 1 FROM custom_field_values v JOIN custom_field_definitions d ON d.id=v.field_id WHERE v.person_id=p.id AND (${match("d.label")} OR ${match("v.value")}))`);
  if (scope === "all" || scope === "relationships") conditions.push(`EXISTS (SELECT 1 FROM relationships r JOIN relationship_types rt ON rt.id=r.relationship_type_id JOIN people other ON other.id=CASE WHEN r.person_id=p.id THEN r.related_person_id ELSE r.person_id END WHERE (r.person_id=p.id OR r.related_person_id=p.id) AND (${match("rt.name")} OR ${match("r.description")} OR ${match("other.first_name")} OR ${match("other.last_name")}))`);
  if (scope === "all" || scope === "groups_tags") conditions.push(`(EXISTS (SELECT 1 FROM person_tags pt JOIN tags t ON t.id=pt.tag_id WHERE pt.person_id=p.id AND ${match("t.name")}) OR EXISTS (SELECT 1 FROM group_members gm JOIN groups g ON g.id=gm.group_id WHERE gm.person_id=p.id AND ${match("g.name")}))`);
  if (scope === "all" || scope === "files_sources") conditions.push(`(EXISTS (SELECT 1 FROM managed_files f WHERE f.person_id=p.id AND (${match("f.original_name")} OR ${match("f.description")})) OR EXISTS (SELECT 1 FROM sources s WHERE s.person_id=p.id AND (${match("s.source_name")} OR ${match("s.source_type")} OR ${match("s.description")} OR ${match("s.notes")})))`);
  if (scope === "all" || scope === "social") conditions.push(`EXISTS (SELECT 1 FROM social_profiles sp WHERE sp.person_id=p.id AND (${match("sp.platform")} OR ${match("sp.username")} OR ${match("sp.profile_url")} OR ${match("sp.display_name")} OR ${match("sp.associated_email")} OR ${match("sp.notes")}))`);
  return db.select<Person[]>(
    `SELECT DISTINCT p.* FROM people p WHERE p.deleted_at IS NULL ${includeArchived ? "" : "AND p.archived_at IS NULL"} AND (${conditions.join(" OR ")}) ORDER BY p.updated_at DESC LIMIT 250`,
    [value],
  );
}

export async function addSearchHistory(query: string, mode: SearchMatchMode, scope: SearchScope) {
  const db = await database();
  await db.execute("INSERT INTO search_history (id,query,match_mode,scope) VALUES ($1,$2,$3,$4)", [crypto.randomUUID(), query.trim(), mode, scope]);
  await db.execute("DELETE FROM search_history WHERE id NOT IN (SELECT id FROM search_history ORDER BY created_at DESC LIMIT 20)");
}

export async function listSearchHistory() {
  const db = await database();
  return db.select<SearchHistory[]>("SELECT * FROM search_history ORDER BY created_at DESC LIMIT 20");
}

export async function listSavedSearches() {
  const db = await database();
  return db.select<SavedSearch[]>("SELECT * FROM saved_searches ORDER BY name COLLATE NOCASE");
}

export async function saveSearch(name: string, query: string, mode: SearchMatchMode, scope: SearchScope) {
  const db = await database();
  const normalized = name.trim();
  if (!normalized) throw new Error("Enter a name for this saved search.");
  await db.execute("INSERT INTO saved_searches (id,name,query,match_mode,scope) VALUES ($1,$2,$3,$4,$5)", [crypto.randomUUID(), normalized, query.trim(), mode, scope]);
  await logActivity("search.saved", normalized, `Saved search “${normalized}”`, "search");
}

export async function deleteSavedSearch(search: SavedSearch) {
  const db = await database();
  await db.execute("DELETE FROM saved_searches WHERE id=$1", [search.id]);
  await logActivity("search.deleted", search.id, `Deleted saved search “${search.name}”`, "search");
}

export async function listProfileSources(personId: string) {
  const db = await database();
  return db.select<ProfileSource[]>(
    `SELECT s.*, COUNT(f.id) AS evidence_count FROM sources s LEFT JOIN managed_files f ON f.source_id=s.id
     WHERE s.person_id=$1 GROUP BY s.id ORDER BY s.updated_at DESC`, [personId],
  );
}

export async function saveProfileSource(personId: string, source: Pick<ProfileSource, "field_key" | "source_name" | "source_type" | "description" | "collected_date" | "notes">, existingId?: string) {
  const db = await database();
  if (!source.source_name.trim()) throw new Error("Enter a source name.");
  if (existingId) {
    await db.execute("UPDATE sources SET field_key=$1,source_name=$2,source_type=$3,description=$4,collected_date=$5,notes=$6,updated_at=CURRENT_TIMESTAMP WHERE id=$7 AND person_id=$8", [source.field_key, source.source_name.trim(), source.source_type, source.description.trim(), source.collected_date, source.notes.trim(), existingId, personId]);
    await logActivity("source.updated", personId, `Updated source “${source.source_name.trim()}”`, "source");
    return existingId;
  }
  const id = crypto.randomUUID();
  await db.execute("INSERT INTO sources (id,person_id,field_key,source_name,source_type,description,collected_date,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [id, personId, source.field_key, source.source_name.trim(), source.source_type, source.description.trim(), source.collected_date, source.notes.trim()]);
  await logActivity("source.created", personId, `Added source “${source.source_name.trim()}”`, "source");
  return id;
}

export async function deleteProfileSource(source: ProfileSource) {
  const db = await database();
  await db.execute("DELETE FROM sources WHERE id=$1", [source.id]);
  await logActivity("source.deleted", source.person_id, `Deleted source “${source.source_name}”`, "source");
}

export async function listManagedFiles(personId: string) {
  const db = await database();
  return db.select<ManagedFile[]>("SELECT * FROM managed_files WHERE person_id=$1 ORDER BY created_at DESC", [personId]);
}

export async function getProfilePhoto(personId: string) {
  const db = await database();
  const rows = await db.select<ManagedFile[]>("SELECT * FROM managed_files WHERE person_id=$1 AND field_key='profile_picture' ORDER BY created_at DESC LIMIT 1", [personId]);
  return rows[0] ?? null;
}

export async function saveProfilePhoto(person: Person, file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file for the profile picture.");
  if (file.size > 25 * 1024 * 1024) throw new Error("Profile pictures must be 25 MB or smaller.");
  const db = await database(); const existing = await getProfilePhoto(person.id);
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) : "img";
  const storageName = `${crypto.randomUUID()}.${extension || "img"}`;
  await invoke("store_managed_file", { storageName, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) });
  try {
    await db.execute("INSERT INTO managed_files (id,person_id,field_key,storage_name,original_name,media_type,file_size,description) VALUES ($1,$2,'profile_picture',$3,$4,$5,$6,'Profile picture')", [crypto.randomUUID(), person.id, storageName, file.name, file.type, file.size]);
  } catch (error) { await invoke("delete_managed_file", { storageName }).catch(() => undefined); throw error; }
  if (existing) { await removeManagedFile(existing); await invoke("delete_managed_file", { storageName: existing.storage_name }); }
  await logActivity("person.photo.updated", person.id, `Updated profile picture for ${displayName(person)}`);
}

export async function listAllManagedFiles() {
  const db = await database();
  return db.select<(ManagedFile & { person_name: string })[]>(`SELECT f.*, TRIM(p.first_name || ' ' || p.middle_name || ' ' || p.last_name) AS person_name
    FROM managed_files f JOIN people p ON p.id=f.person_id ORDER BY f.created_at DESC LIMIT 1000`);
}

export async function getPerson(personId: string) {
  const db = await database();
  const rows = await db.select<Person[]>("SELECT * FROM people WHERE id=$1", [personId]);
  return rows[0] ?? null;
}

export async function addManagedFile(file: Omit<ManagedFile, "created_at">) {
  const db = await database();
  await db.execute("INSERT INTO managed_files (id,person_id,source_id,field_key,storage_name,original_name,media_type,file_size,description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [file.id, file.person_id, file.source_id, file.field_key, file.storage_name, file.original_name, file.media_type, file.file_size, file.description]);
  await logActivity("file.attached", file.person_id, `Added file “${file.original_name}”`, "file");
}

export async function updateManagedFileDescription(file: ManagedFile, description: string) {
  const db = await database();
  await db.execute("UPDATE managed_files SET description=$1 WHERE id=$2", [description.trim(), file.id]);
  await logActivity("file.updated", file.person_id, `Updated file details for “${file.original_name}”`, "file");
}

export async function removeManagedFile(file: ManagedFile) {
  const db = await database();
  await db.execute("DELETE FROM managed_files WHERE id=$1", [file.id]);
  await logActivity("file.deleted", file.person_id, `Removed file “${file.original_name}”`, "file");
}

export async function listSocialProfiles(personId: string) {
  const db = await database();
  return db.select<SocialProfile[]>("SELECT * FROM social_profiles WHERE person_id=$1 ORDER BY platform COLLATE NOCASE, username COLLATE NOCASE", [personId]);
}

export async function saveSocialProfile(personId: string, profile: Pick<SocialProfile, "platform" | "username" | "profile_url" | "display_name" | "associated_email" | "source_id" | "notes">, existingId?: string) {
  const db = await database();
  if (!profile.platform.trim()) throw new Error("Enter a social platform.");
  if (profile.profile_url.trim()) {
    let parsed: URL;
    try { parsed = new URL(profile.profile_url.trim()); } catch { throw new Error("Enter a valid social profile URL."); }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Social profile links must use HTTP or HTTPS.");
  }
  if (existingId) {
    await db.execute("UPDATE social_profiles SET platform=$1,username=$2,profile_url=$3,display_name=$4,associated_email=$5,source_id=$6,notes=$7,updated_at=CURRENT_TIMESTAMP WHERE id=$8 AND person_id=$9", [profile.platform.trim(), profile.username.trim(), profile.profile_url.trim(), profile.display_name.trim(), profile.associated_email.trim(), profile.source_id, profile.notes.trim(), existingId, personId]);
    await logActivity("social_profile.updated", personId, `Updated ${profile.platform.trim()} social profile`, "social_profile"); return existingId;
  }
  const id = crypto.randomUUID();
  await db.execute("INSERT INTO social_profiles (id,person_id,platform,username,profile_url,display_name,associated_email,source_id,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, personId, profile.platform.trim(), profile.username.trim(), profile.profile_url.trim(), profile.display_name.trim(), profile.associated_email.trim(), profile.source_id, profile.notes.trim()]);
  await logActivity("social_profile.created", personId, `Added ${profile.platform.trim()} social profile`, "social_profile"); return id;
}

export async function deleteSocialProfile(profile: SocialProfile) {
  const db = await database();
  await db.execute("DELETE FROM social_profiles WHERE id=$1", [profile.id]);
  await logActivity("social_profile.deleted", profile.person_id, `Removed ${profile.platform} social profile`, "social_profile");
}

async function logActivity(action: string, id: string, description: string, entityType = "person") {
  const db = await database();
  await db.execute("INSERT INTO activities (id, action, entity_type, entity_id, description) VALUES ($1, $2, $3, $4, $5)", [crypto.randomUUID(), action, entityType, id, description]);
}

export async function savePerson(draft: PersonDraft, existingId?: string) {
  const db = await database();
  const id = existingId ?? crypto.randomUUID();
  const values = [draft.first_name.trim(), draft.middle_name.trim(), draft.last_name.trim(), draft.nickname.trim(), draft.date_of_birth || null, draft.occupation.trim(), draft.city.trim(), draft.notes.trim()];
  if (existingId) {
    await db.execute("UPDATE people SET first_name=$1, middle_name=$2, last_name=$3, nickname=$4, date_of_birth=$5, occupation=$6, city=$7, notes=$8, updated_at=CURRENT_TIMESTAMP WHERE id=$9", [...values, id]);
    await logActivity("person.updated", id, `Updated ${[draft.first_name, draft.last_name].filter(Boolean).join(" ") || "profile"}`);
  } else {
    await db.execute("INSERT INTO people (id, first_name, middle_name, last_name, nickname, date_of_birth, occupation, city, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, ...values]);
    await logActivity("person.created", id, `Created ${[draft.first_name, draft.last_name].filter(Boolean).join(" ") || "profile"}`);
  }
}

export async function updatePersonalDetails(person: Person, details: PersonalDetails) {
  const db = await database();
  await db.execute(
    `UPDATE people SET place_of_birth=$1, gender=$2, father_name=$3, mother_name=$4,
     phone_numbers=$5, email_addresses=$6, national_id=$7, address=$8, country=$9,
     city=$10, occupation=$11, education=$12, workplace=$13, blood_group=$14,
     marital_status=$15, relationship_status=$16, website=$17,
     updated_at=CURRENT_TIMESTAMP WHERE id=$18`,
    [details.place_of_birth, details.gender, details.father_name, details.mother_name,
      details.phone_numbers, details.email_addresses, details.national_id, details.address,
      details.country, details.city, details.occupation, details.education, details.workplace,
      details.blood_group, details.marital_status, details.relationship_status, details.website, person.id],
  );
  await logActivity("person.personal_data.updated", person.id, `Updated personal data for ${displayName(person)}`);
}

export async function listCharacteristics(personId: string) {
  const db = await database();
  return db.select<Characteristic[]>("SELECT * FROM characteristics WHERE person_id=$1 ORDER BY category COLLATE NOCASE, value COLLATE NOCASE", [personId]);
}

export async function addCharacteristic(person: Person, category: string, value: string) {
  const db = await database();
  await db.execute("INSERT INTO characteristics (id, person_id, category, value) VALUES ($1,$2,$3,$4)", [crypto.randomUUID(), person.id, category.trim(), value.trim()]);
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  await logActivity("person.characteristic.added", person.id, `Added ${category.trim().toLocaleLowerCase()} to ${displayName(person)}`);
}

export async function removeCharacteristic(item: Characteristic) {
  const db = await database();
  await db.execute("DELETE FROM characteristics WHERE id=$1", [item.id]);
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [item.person_id]);
  await logActivity("person.characteristic.removed", item.person_id, `Removed a ${item.category.toLocaleLowerCase()} from a profile`);
}

export async function listCustomFields(personId: string, section = "personal") {
  const db = await database();
  return db.select<CustomField[]>(
    `SELECT d.id, d.label, d.section_key, d.field_type, d.options_json, d.position, v.value
     FROM custom_field_definitions d LEFT JOIN custom_field_values v
       ON v.field_id=d.id AND v.person_id=$1
     WHERE d.section_key=$2 ORDER BY d.position, d.label COLLATE NOCASE`,
    [personId, section],
  );
}

export async function addCustomField(label: string, type: CustomFieldType, options: string[] = []) {
  const normalized = label.trim();
  if (!normalized) throw new Error("Enter a name for this custom field.");
  if ((type === "select" || type === "multi_select") && options.length === 0) throw new Error("Add at least one option for this selection field.");
  const db = await database();
  const id = crypto.randomUUID();
  await db.execute("INSERT INTO custom_field_definitions (id, label, field_type, options_json, position) VALUES ($1,$2,$3,$4,(SELECT COALESCE(MAX(position),0)+1 FROM custom_field_definitions WHERE section_key='personal'))", [id, normalized, type, JSON.stringify(options)]);
  await logActivity("custom_field.created", id, `Created custom field “${normalized}”`, "custom_field");
}

export async function saveCustomFieldValue(person: Person, field: CustomField, value: string) {
  const db = await database();
  await db.execute(
    `INSERT INTO custom_field_values (person_id, field_id, value) VALUES ($1,$2,$3)
     ON CONFLICT(person_id, field_id) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`,
    [person.id, field.id, value],
  );
  await db.execute("UPDATE people SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  await logActivity("person.custom_field.updated", person.id, `Updated “${field.label}” for ${displayName(person)}`);
}

export async function deleteCustomField(field: CustomField) {
  const db = await database();
  await db.execute("DELETE FROM custom_field_definitions WHERE id=$1", [field.id]);
  await logActivity("custom_field.deleted", field.id, `Deleted custom field “${field.label}” and its saved values`, "custom_field");
}

export async function setFavorite(person: Person) {
  const db = await database();
  const favorite = person.favorite ? 0 : 1;
  await db.execute("UPDATE people SET favorite=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [favorite, person.id]);
  await logActivity(favorite ? "person.favorited" : "person.unfavorited", person.id, `${favorite ? "Added" : "Removed"} ${displayName(person)} ${favorite ? "to" : "from"} favorites`);
}

export async function movePerson(person: Person, target: "archive" | "trash" | "restore") {
  const db = await database();
  if (target === "archive") await db.execute("UPDATE people SET archived_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  if (target === "trash") await db.execute("UPDATE people SET deleted_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  if (target === "restore") await db.execute("UPDATE people SET deleted_at=NULL, archived_at=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=$1", [person.id]);
  const action = { archive: "person.archived", trash: "person.trashed", restore: "person.restored" }[target];
  await logActivity(action, person.id, `${target === "restore" ? "Restored" : target === "archive" ? "Archived" : "Moved to trash"} ${person.first_name} ${person.last_name}`.trim());
}

export async function permanentlyDelete(person: Person) {
  const db = await database();
  const files = await listManagedFiles(person.id);
  for (const file of files) await invoke("delete_managed_file", { storageName: file.storage_name });
  await db.execute("DELETE FROM people WHERE id=$1", [person.id]);
  await logActivity("person.deleted", person.id, `Permanently deleted ${person.first_name} ${person.last_name}`.trim());
}

export function displayName(person: Person) {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(" ") || "Untitled profile";
}
