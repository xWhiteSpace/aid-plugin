import { describe, expect, it } from "vitest";
import { allowedTypes, applyDrafts, canHide, canReverse, checkCreate } from "./edit";
import type { ThreadItem, ThreadLink, ThreadType } from "./types";

function item(id: string, type: string, extra: Partial<ThreadItem> = {}): ThreadItem {
  return { id, type, title: id, data: extra.data || {}, lane: "SWE.3", ...extra };
}

const types: ThreadType[] = [
  { id: "blocks", label: "blocks", reverse: "waits for", flow: "forward", store: "github", from: ["issue"], to: ["issue"], out: "0..*", in: "0..*", loops: false, can_hide: false },
  { id: "relates_to", label: "relates to", reverse: "relates to", flow: "none", store: "links", from: ["*"], to: ["*"], out: "0..*", in: "0..*", loops: true, can_hide: false },
  { id: "derives", label: "comes from", reverse: "leads to", flow: "reverse", store: "proposal", from: ["record:REQ"], to: ["record:USR"], out: "1..*", in: "0..*", loops: false, can_hide: true },
  { id: "in_stage", label: "is in stage", reverse: "contains", flow: "none", store: "github", from: ["issue"], to: ["stage"], out: "1", in: "0..*", loops: false, can_hide: false },
  { id: "evidences", label: "proves", reverse: "is proven by", flow: "reverse", store: "proposal", from: ["evidence"], to: ["test"], out: "1..*", in: "0..*", loops: false, can_hide: false },
  { id: "changes", label: "changes", reverse: "is changed by", flow: "forward", store: "derived", from: ["pr"], to: ["file"], out: "0..*", in: "0..*", loops: false, can_hide: true },
  { id: "delivers", label: "delivers", reverse: "is delivered by", flow: "forward", store: "derived", from: ["issue"], to: ["record", "test", "evidence"], out: "0..*", in: "0..*", loops: false, can_hide: true },
  { id: "x:inspired-by", label: "was inspired by", reverse: "inspired", flow: "reverse", store: "links", from: ["issue"], to: ["file"], out: "0..*", in: "0..*", loops: false, can_hide: true },
];

const items = new Map<string, ThreadItem>([
  ["issue:42", item("issue:42", "issue")],
  ["issue:43", item("issue:43", "issue")],
  ["record:REQ-ACME-012", item("record:REQ-ACME-012", "record", { data: { kind: "REQ" } })],
  ["record:USR-ACME-007", item("record:USR-ACME-007", "record", { data: { kind: "USR" } })],
  ["record:USR-OTHR-001", item("record:USR-OTHR-001", "record", { data: { kind: "USR" } })],
  ["file:src/login.py", item("file:src/login.py", "file")],
  ["stage:SWE.3", item("stage:SWE.3", "stage")],
  ["pr:57", item("pr:57", "pr")],
  ["record:EVD-ACME-009", item("record:EVD-ACME-009", "evidence", { data: { kind: "EVD" } })],
  ["record:TST-ACME-044", item("record:TST-ACME-044", "test", { data: { kind: "TST" } })],
]);

const typeMap = new Map(types.map((row) => [row.id, row]));

function link(frm: string, type: string, to: string, origin = "github"): ThreadLink {
  const spec = typeMap.get(type);
  return {
    from_id: frm,
    type,
    to_id: to,
    origin,
    state: "live",
    label: spec?.label || type,
    reverse: spec?.reverse || type,
    flow: spec?.flow || "none",
    store: spec?.store,
  };
}

describe("relationship editing", () => {
  it("creates, retypes, reverses, reconnects, hides and deletes drafts", () => {
    const created = applyDrafts([], [], [{ op: "create", from: "issue:42", type: "relates_to", to: "issue:43" }], items, typeMap);
    expect(created.error).toBeNull();
    expect(created.links[0].draft).toBe(true);
    const retyped = applyDrafts(created.links, [], [{ op: "retype", from: "issue:42", type: "relates_to", to: "issue:43", new_type: "blocks" }], items, typeMap);
    expect(retyped.error).toBeNull();
    expect(retyped.links[0].type).toBe("blocks");
    const reversed = applyDrafts([link("issue:42", "relates_to", "issue:43", "user")], [], [{ op: "reverse", from: "issue:42", type: "relates_to", to: "issue:43" }], items, typeMap);
    expect(reversed.links[0].from_id).toBe("issue:43");
    const moved = applyDrafts([link("issue:42", "relates_to", "issue:43", "user")], [], [{
      op: "reconnect", from: "issue:42", type: "relates_to", to: "issue:43", new_from: "issue:42", new_to: "file:src/login.py",
    }], items, typeMap);
    expect(moved.links[0].to_id).toBe("file:src/login.py");
    const hidden = applyDrafts([link("pr:57", "changes", "file:src/login.py", "default")], [], [{
      op: "hide", from: "pr:57", type: "changes", to: "file:src/login.py",
    }], items, typeMap);
    expect(hidden.links).toHaveLength(0);
    expect(hidden.hidden).toHaveLength(1);
    const removed = applyDrafts([link("issue:42", "relates_to", "issue:43", "user")], [], [{
      op: "delete", from: "issue:42", type: "relates_to", to: "issue:43",
    }], items, typeMap);
    expect(removed.links).toHaveLength(0);
  });

  it("refuses a circle and a wrong type", () => {
    const circle = checkCreate(items, typeMap, [link("issue:42", "blocks", "issue:43")], "issue:43", "blocks", "issue:42");
    expect(circle).toContain("circle");
    expect(circle).toContain("#43");
    const wrong = checkCreate(items, typeMap, [], "issue:42", "derives", "issue:43");
    expect(wrong).toContain("type not allowed");
    const cross = checkCreate(items, typeMap, [], "record:REQ-ACME-012", "derives", "record:USR-OTHR-001");
    expect(cross).toContain("across projects");
  });

  it("keeps hide rules and reverse rules", () => {
    expect(canHide(typeMap.get("in_stage"), "in_stage")).toBe(false);
    expect(canHide(typeMap.get("blocks"), "blocks")).toBe(false);
    expect(canHide(typeMap.get("evidences"), "evidences")).toBe(false);
    expect(canHide(typeMap.get("changes"), "changes")).toBe(true);
    expect(canReverse(typeMap.get("derives"), link("record:REQ-ACME-012", "derives", "record:USR-ACME-007", "published"), items)).toBe(false);
    expect(canReverse(typeMap.get("relates_to"), link("issue:42", "relates_to", "issue:43", "user"), items)).toBe(true);
    const hideBlocks = applyDrafts([link("issue:42", "blocks", "issue:43")], [], [{
      op: "hide", from: "issue:42", type: "blocks", to: "issue:43",
    }], items, typeMap);
    expect(hideBlocks.error).toContain("cannot hide");
    const delWorked = applyDrafts([link("issue:42", "delivers", "record:REQ-ACME-012", "published")], [], [{
      op: "delete", from: "issue:42", type: "delivers", to: "record:REQ-ACME-012",
    }], items, typeMap);
    expect(delWorked.error).toContain("Hide");
  });

  it("lists allowed types and keeps custom types from blocking", () => {
    const allowed = allowedTypes(items, types, [], "issue:42", "file:src/login.py");
    expect(allowed.some((row) => row.spec.id === "relates_to")).toBe(true);
    expect(allowed.some((row) => row.spec.id === "blocks")).toBe(false);
    expect(allowed.some((row) => row.spec.id === "x:inspired-by")).toBe(true);
    const issues = allowedTypes(items, types, [link("issue:42", "blocks", "issue:43")], "issue:43", "issue:42");
    expect(issues.some((row) => row.spec.id === "blocks")).toBe(true);
    const custom = typeMap.get("x:inspired-by");
    expect(custom?.store).toBe("links");
  });
});
