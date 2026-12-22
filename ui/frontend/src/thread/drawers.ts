import type { DrawerField, ThreadItem, ThreadLink, ThreadType } from "./types";
import { ITEM_TYPES, LINK_TYPES } from "./types";

function text(value: unknown, fallback = "—"): string {
  if (value === null || value === undefined || value === "") return fallback;
  if (Array.isArray(value)) return value.length ? value.map((item) => text(item, "")).filter(Boolean).join(", ") : fallback;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function dataOf(item: ThreadItem): Record<string, unknown> {
  return item.data || {};
}

function field(label: string, value: unknown, jump?: string): DrawerField {
  return { label, value: text(value), jump };
}

export function itemDrawerFields(item: ThreadItem): DrawerField[] {
  const data = dataOf(item);
  const kind = text(data.kind || item.type, item.type);
  if (item.type === "agent") {
    return [
      field("Name", item.title),
      field("Team", item.team || data.team),
      field("Leader", data.role === "orchestrator" || data.leader ? "yes" : "no"),
      field("Expertise", data.expertise || data.description),
      field("Model", data.model),
      field("May make", data.kinds || data.make),
      field("May sign", data.sign),
    ];
  }
  if (item.type === "team") {
    return [
      field("Name", item.title),
      field("Leader", data.leader),
      field("Open issues", data.open_issues),
      field("Members", data.members),
      field("Outputs", data.outputs),
      field("Contract", data.contract || `teams/${item.id.replace("team:", "")}/TeamRules.md`),
    ];
  }
  if (item.type === "contract") {
    return [
      field("Name", item.title),
      field("Rules", data.rule_count ?? data.rules),
      field("Locked", data.locked),
      field("Replaced", data.replaced),
    ];
  }
  if (item.type === "stage") {
    return [
      field("Id", item.id.replace("stage:", "")),
      field("Name", item.title),
      field("Open issues", data.open_issues),
      field("Team", data.teams || item.team),
      field("Record kinds", data.records),
      field("Old ids", data.was),
    ];
  }
  if (item.type === "issue") {
    const number = item.id.replace("issue:", "");
    return [
      field("Number", `#${number}`),
      field("Title", item.title),
      field("Column", item.status),
      field("Stage", item.stage),
      field("Team", item.team),
      field("Waiting", item.waiting && item.waiting.length ? item.waiting.join(", ") : "no"),
      field("Text", data.body || data.text),
      field("Gates", data.gates),
      field("Blockers", item.waiting),
      field("Records", data.records),
      field("PRs", data.pr),
      field("History", item.history),
    ];
  }
  if (item.type === "pr") {
    return [
      field("Number", `#${item.id.replace("pr:", "")}`),
      field("Title", item.title),
      field("State", item.status),
      field("Closes", data.closes || data.body),
      field("Files", data.files),
      field("Checks", data.checks),
    ];
  }
  if (item.type === "file") {
    return [
      field("Path", item.title || item.id.replace("file:", "")),
      field("Last change", item.updated_at || data.updated_at),
      field("Units and tests", data.traces),
      field("PRs", data.prs),
    ];
  }
  if (item.type === "record") {
    const rows = [
      field("Id", item.id.replace("record:", "")),
      field("Title", item.title),
      field("Kind", kind),
    ];
    if (String(kind) === "REQ" || item.id.startsWith("record:REQ-")) {
      rows.push(field("Proven", item.proof || "not proven"));
    }
    rows.push(
      field("Text", data.text || data.body || data.title),
      field("Version", data.version || data.graph_version),
      field("Links", data.links),
      field("History", item.history),
    );
    return rows;
  }
  if (item.type === "test") {
    return [
      field("Id", item.id.replace("record:", "")),
      field("Title", item.title),
      field("Level", data.level),
      field("Result", item.result || data.outcome || "not run"),
      field("Cases", data.cases),
      field("Targets", data.targets),
      field("Evidence", data.evidence),
    ];
  }
  if (item.type === "evidence") {
    return [
      field("Result", data.outcome === "fail" ? "fail ✕" : data.outcome === "pass" ? "pass ✓" : text(data.outcome)),
      field("Date", data.ran_at || item.updated_at),
      field("Command", data.command),
      field("Commit", data.commit),
      field("Output file", data.output || data.output_file),
    ];
  }
  if (item.type === "note") {
    return [field("Text", item.title || data.text), field("Colour", data.colour)];
  }
  return [field("Id", item.id), field("Title", item.title), field("Type", item.type)];
}

export function linkDrawerFields(link: ThreadLink, spec?: ThreadType | null): DrawerField[] {
  const label = spec?.label || link.label || link.type;
  const reverse = spec?.reverse || link.reverse || label;
  const flow = spec?.flow || link.flow || "none";
  const from = link.from_id;
  const to = link.to_id;
  let direction = "none";
  if (flow === "forward") direction = `to ${to}`;
  if (flow === "reverse") direction = `to ${from}`;
  const meaning = `${label}: ${from} → ${to} (${reverse})`;
  const wait =
    link.type === "blocks" ? (link.waiting ? "yes, still waiting" : "yes, cleared") : "no";
  const look = link.look || spec?.look || {};
  const rows: DrawerField[] = [
    field("Type", link.type),
    field("From", from, from),
    field("To", to, to),
    field("Meaning", meaning),
    field("Direction", direction),
    field("Origin", link.origin),
    field("Saved in", link.store || spec?.store),
    field("Makes work wait?", wait),
    field("State", link.state || "live"),
    field("Added by, when", [link.added_by, link.added_at].filter(Boolean).join(", ") || "—"),
    field("Note", link.note),
    field("Look", look),
  ];
  if (link.type === "evidences") {
    rows.splice(11, 0, field("Proof", link.note || "see evidence"));
  } else {
    rows.splice(11, 0, field("Proof", "—"));
  }
  return rows;
}

export function itemDrawerCoversPlan(): boolean {
  return ITEM_TYPES.every((type) => itemDrawerFields({
    id: `${type}:sample`,
    type,
    title: "Sample",
    data: { kind: type === "record" ? "REQ" : type, outcome: "pass", level: "acceptance" },
    lane: "shared",
  }).length > 0);
}

export function linkDrawerCoversPlan(): boolean {
  return LINK_TYPES.every((type) => linkDrawerFields({
    from_id: "issue:1",
    type,
    to_id: "issue:2",
    origin: "default",
    state: "live",
    label: type,
    reverse: type,
    flow: type === "relates_to" || type === "in_stage" ? "none" : "forward",
  }).some((row) => row.label === "Type"));
}
