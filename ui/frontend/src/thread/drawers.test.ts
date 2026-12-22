import { describe, expect, it } from "vitest";
import { itemDrawerFields, linkDrawerFields } from "./drawers";
import { ITEM_TYPES, LINK_TYPES, type ThreadItem, type ThreadLink } from "./types";

function sampleItem(type: string): ThreadItem {
  return {
    id: type === "issue" ? "issue:42" : type === "pr" ? "pr:57" : type === "file" ? "file:src/login.py" : `record:REQ-ACME-012`,
    type,
    title: "Sample",
    status: "Done",
    stage: "SWE.3",
    team: "build",
    data: {
      kind: type === "record" ? "REQ" : type === "test" ? "TST" : type === "evidence" ? "EVD" : undefined,
      level: "acceptance",
      outcome: "pass",
      ran_at: "2026-12-22T10:00:00Z",
      body: "Sign in with email",
      records: ["USR-ACME-007"],
      files: ["src/login.py"],
      members: ["adept"],
      leader: "adept",
      teams: ["build"],
      records_kinds: ["UNT"],
    },
    lane: "SWE.3",
    proof: "proven",
    waiting: [],
    result: "pass",
    history: [],
  };
}

function sampleLink(type: string): ThreadLink {
  return {
    from_id: "record:REQ-ACME-012",
    type,
    to_id: "record:USR-ACME-007",
    origin: "published",
    state: "live",
    label: type,
    reverse: type,
    flow: type === "relates_to" || type === "in_stage" || type === "assigned_to" ? "none" : "reverse",
    store: "proposal",
    look: { colour: "#4fd1c5", line: "solid" },
    waiting: type === "blocks",
  };
}

describe("property drawers", () => {
  it("gives every item type the plan fields", () => {
    for (const type of ITEM_TYPES) {
      const fields = itemDrawerFields(sampleItem(type));
      expect(fields.length).toBeGreaterThan(1);
      expect(fields.every((row) => row.label && row.value)).toBe(true);
    }
    const issue = itemDrawerFields(sampleItem("issue")).map((row) => row.label);
    expect(issue).toEqual(expect.arrayContaining(["Number", "Title", "Column", "Stage", "Team", "Waiting", "Text"]));
    const record = itemDrawerFields(sampleItem("record")).map((row) => row.label);
    expect(record).toEqual(expect.arrayContaining(["Id", "Title", "Kind", "Proven", "Text", "Version"]));
    const evidence = itemDrawerFields(sampleItem("evidence")).map((row) => row.label);
    expect(evidence).toEqual(expect.arrayContaining(["Result", "Date", "Command", "Commit", "Output file"]));
  });

  it("gives every link type the plan fields", () => {
    for (const type of LINK_TYPES) {
      const labels = linkDrawerFields(sampleLink(type)).map((row) => row.label);
      expect(labels).toEqual([
        "Type",
        "From",
        "To",
        "Meaning",
        "Direction",
        "Origin",
        "Saved in",
        "Makes work wait?",
        "State",
        "Added by, when",
        "Note",
        "Proof",
        "Look",
      ]);
    }
    const blocks = linkDrawerFields(sampleLink("blocks"));
    expect(blocks.find((row) => row.label === "Makes work wait?")?.value).toContain("waiting");
    const relates = linkDrawerFields(sampleLink("relates_to"));
    expect(relates.find((row) => row.label === "Direction")?.value).toBe("none");
  });
});
