import Database from "@tauri-apps/plugin-sql";
import { isTauri } from "@tauri-apps/api/core";
import type { Activity, Person, PersonDraft } from "./types";

let connection: Promise<Database> | undefined;
export const isDesktop = isTauri();
export function database() {
  if (!isDesktop) return Promise.reject(new Error("VoidManager's SQLite database is available in the Windows desktop app."));
  connection ??= Database.load("sqlite:voidmanager.db");
  return connection;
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
  const [[people], [groups], [tags], activities] = await Promise.all([
    db.select<{ count: number }[]>("SELECT COUNT(*) as count FROM people WHERE archived_at IS NULL AND deleted_at IS NULL"),
    db.select<{ count: number }[]>("SELECT COUNT(*) as count FROM groups"),
    db.select<{ count: number }[]>("SELECT COUNT(*) as count FROM tags"),
    db.select<Activity[]>("SELECT * FROM activities ORDER BY created_at DESC LIMIT 6"),
  ]);
  return { people: people?.count ?? 0, groups: groups?.count ?? 0, tags: tags?.count ?? 0, activities };
}

async function logActivity(action: string, id: string, description: string) {
  const db = await database();
  await db.execute("INSERT INTO activities (id, action, entity_type, entity_id, description) VALUES ($1, $2, 'person', $3, $4)", [crypto.randomUUID(), action, id, description]);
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

export async function setFavorite(person: Person) {
  const db = await database();
  const favorite = person.favorite ? 0 : 1;
  await db.execute("UPDATE people SET favorite=$1, updated_at=CURRENT_TIMESTAMP WHERE id=$2", [favorite, person.id]);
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
  await db.execute("DELETE FROM people WHERE id=$1", [person.id]);
  await logActivity("person.deleted", person.id, `Permanently deleted ${person.first_name} ${person.last_name}`.trim());
}

export function displayName(person: Person) {
  return [person.first_name, person.middle_name, person.last_name].filter(Boolean).join(" ") || "Untitled profile";
}
