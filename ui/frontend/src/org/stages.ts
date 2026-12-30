import type { Engineer, Issue, VKind } from "../types";

export const PROCESS_ORDER = [
  "SYS.2",
  "SYS.3",
  "SWE.1",
  "SWE.2",
  "SWE.3",
  "SWE.4",
  "SWE.5",
  "SWE.6",
  "SYS.4",
  "SYS.5",
] as const;

export type ProcessId = (typeof PROCESS_ORDER)[number];

export const PROCESS_TITLES: Record<ProcessId, string> = {
  "SYS.2": "System Requirements Analysis",
  "SYS.3": "System Architectural Design",
  "SWE.1": "Software Requirements Analysis",
  "SWE.2": "Software Architectural Design",
  "SWE.3": "Software Detailed Design and Unit Construction",
  "SWE.4": "Software Unit Verification",
  "SWE.5": "Software Component Verification and Integration Verification",
  "SWE.6": "Software Verification",
  "SYS.4": "System Integration and Integration Verification",
  "SYS.5": "System Verification",
};

export const PROCESS_OWNERS: Record<ProcessId, string[]> = {
  "SYS.2": ["req-guardian"],
  "SYS.3": ["system-designer"],
  "SWE.1": ["req-guardian"],
  "SWE.2": ["system-designer"],
  "SWE.3": ["unit-designer", "adept"],
  "SWE.4": ["test-master"],
  "SWE.5": ["test-master"],
  "SWE.6": ["test-master"],
  "SYS.4": ["test-master"],
  "SYS.5": ["test-master"],
};

export const PROCESS_NOTES: Record<ProcessId, string[]> = {
  "SYS.2": ["functional-specs"],
  "SYS.3": ["functional-specs"],
  "SWE.1": [],
  "SWE.2": [],
  "SWE.3": [],
  "SWE.4": [],
  "SWE.5": [],
  "SWE.6": [],
  "SYS.4": [],
  "SYS.5": [],
};

export type Duty = {
  id: string;
  label: string;
  detail: string;
  agents: string[];
  process?: ProcessId;
};

export const SUPPORT_DUTIES: Duty[] = [
  { id: "duty-challenge", label: "Challenge", detail: "Stage and Done review", agents: ["last-boss"] },
  { id: "duty-publish", label: "Publish", detail: "SSOT gate", agents: ["ssot-gate"] },
  { id: "duty-research", label: "Research", detail: "Reuse briefs", agents: ["researcher"] },
  { id: "duty-tools", label: "Tools", detail: "Approve tools", agents: ["tools-manager"] },
  { id: "duty-board", label: "Board", detail: "Workflow Status", agents: ["issue-manager"] },
];

const PROCESS_RE = /\b(SYS\.[1-5]|SWE\.[1-6]|SUP\.9)\b/;

export type LiveWork = {
  issueNumber: number;
  title: string;
  process: ProcessId | null;
  kind: VKind | null;
};

export function processDuties(): Duty[] {
  return PROCESS_ORDER.map((process) => ({
    id: `duty-${process}`,
    label: process,
    detail: PROCESS_TITLES[process],
    agents: [...PROCESS_OWNERS[process], ...PROCESS_NOTES[process]],
    process,
  }));
}

export function allDuties(): Duty[] {
  return [...processDuties(), ...SUPPORT_DUTIES];
}

export function stagesForAgent(agentId: string): ProcessId[] {
  return PROCESS_ORDER.filter(
    (process) => PROCESS_OWNERS[process].includes(agentId) || PROCESS_NOTES[process].includes(agentId),
  );
}

export function dutiesForAgent(agentId: string): Duty[] {
  return allDuties().filter((duty) => duty.agents.includes(agentId));
}

export function issueProcess(issue: Pick<Issue, "title" | "labels">): ProcessId | null {
  const hay = `${issue.title} ${issue.labels.join(" ")}`;
  const match = hay.match(PROCESS_RE);
  const value = match?.[1];
  return PROCESS_ORDER.includes(value as ProcessId) ? (value as ProcessId) : null;
}

export function liveWorkFromIssues(issues: Issue[]): LiveWork[] {
  return issues
    .filter((issue) => issue.state === "open")
    .map((issue) => ({
      issueNumber: issue.number,
      title: issue.title,
      process: issueProcess(issue),
      kind: issue.kind ?? null,
    }))
    .filter((row) => row.process || row.kind);
}

export function workForAgent(agent: Pick<Engineer, "id" | "kinds">, work: LiveWork[]): LiveWork[] {
  const stages = new Set(stagesForAgent(agent.id));
  return work.filter((row) => {
    if (row.process) return stages.has(row.process);
    return !!row.kind && agent.kinds.includes(row.kind);
  });
}

export function workForProcess(process: ProcessId, work: LiveWork[]): LiveWork[] {
  return work.filter((row) => row.process === process);
}

export function workForDuty(duty: Duty, work: LiveWork[]): LiveWork[] {
  if (duty.process) return workForProcess(duty.process, work);
  if (duty.id === "duty-challenge") return work.filter((row) => row.process);
  return [];
}
