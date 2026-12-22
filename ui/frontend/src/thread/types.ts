export type ThreadLane = {
  id: string;
  name: string;
  colour: string;
};

export type ThreadItem = {
  id: string;
  type: string;
  title: string;
  status?: string | null;
  stage?: string | null;
  team?: string | null;
  url?: string | null;
  data: Record<string, unknown>;
  updated_at?: string | null;
  lane: string;
  proof?: string | null;
  waiting?: string[];
  result?: string | null;
  history?: Array<Record<string, unknown>>;
  stage_warning?: boolean;
};

export type ThreadLink = {
  from_id: string;
  type: string;
  to_id: string;
  origin: string;
  state: string;
  hidden?: number;
  added_by?: string | null;
  added_at?: string | null;
  note?: string | null;
  label: string;
  reverse: string;
  flow: string;
  store?: string | null;
  look?: Record<string, unknown>;
  waiting?: boolean;
};

export type ThreadType = {
  id: string;
  label: string;
  reverse: string;
  flow: string;
  store?: string | null;
  look?: Record<string, unknown>;
  from?: string[];
  to?: string[];
  out?: string;
  in?: string;
  loops?: boolean;
  can_hide?: boolean;
};

export type ThreadPayload = {
  lanes: ThreadLane[];
  items: ThreadItem[];
  links: ThreadLink[];
  hiddenLinks?: ThreadLink[];
  hiddenCount?: number;
  types: ThreadType[];
  customTypes?: Array<Record<string, unknown>>;
  look?: Record<string, unknown>;
  readOnly: boolean;
  canEdit?: boolean;
};

export type LinkDraft = {
  op: "create" | "retype" | "reverse" | "reconnect" | "hide" | "show" | "delete";
  from: string;
  type: string;
  to: string;
  new_type?: string;
  new_from?: string;
  new_to?: string;
};

export type SaveWrite = {
  action: string;
  from?: string;
  type?: string;
  to?: string;
  store?: string;
  where: string;
};

export type DrawerField = {
  label: string;
  value: string;
  jump?: string;
};

export const ITEM_TYPES = [
  "agent",
  "team",
  "contract",
  "stage",
  "issue",
  "pr",
  "file",
  "record",
  "test",
  "evidence",
  "note",
] as const;

export const LINK_TYPES = [
  "leads",
  "member_of",
  "reports_to",
  "governs",
  "default_team",
  "in_stage",
  "assigned_to",
  "blocks",
  "closes",
  "changes",
  "delivers",
  "derives",
  "implements",
  "allocated_to",
  "integrates_with",
  "depends_on",
  "refines",
  "verifies",
  "evidences",
  "uses",
  "supersedes",
  "coded_in",
  "tested_in",
  "documents",
  "relates_to",
] as const;
