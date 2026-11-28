export type Person = {
  id: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  nickname: string;
  date_of_birth: string | null;
  occupation: string;
  city: string;
  notes: string;
  favorite: number;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PersonDraft = Pick<Person, "first_name" | "middle_name" | "last_name" | "nickname" | "date_of_birth" | "occupation" | "city" | "notes">;
export type Activity = { id: string; action: string; entity_type: string; entity_id: string | null; description: string; created_at: string };
