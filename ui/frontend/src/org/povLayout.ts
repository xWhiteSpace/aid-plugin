import type { Edge, Node } from "@xyflow/react";
import type { Engineer, Issue, VKind } from "../types";
import {
  PROCESS_ORDER,
  PROCESS_OWNERS,
  PROCESS_TITLES,
  dutiesForAgent,
  liveWorkFromIssues,
  stagesForAgent,
  workForAgent,
  workForDuty,
  workForProcess,
  allDuties,
  type LiveWork,
  type ProcessId,
} from "./stages";

export type ChartPov = "ai" | "responsibility" | "stage";

export const AGENT_W = 292;
export const AGENT_H = 214;
export const STAGE_W = 228;
export const STAGE_H = 92;
export const DUTY_W = 210;
export const DUTY_H = 78;
export const ROOT_W = 160;
export const ROOT_H = 44;

export type AgentNodeData = {
  engineerId: string;
  name: string;
  duty: string;
  kinds: VKind[];
  stages: ProcessId[];
  source: Engineer["source"];
  work: LiveWork[];
  working: boolean;
  nodeClass: "AI Agent";
  idNumber: string;
  picture: string;
  createdBy: string;
  updatedAt: string;
  skills: string[];
  tools: string[];
  model: string;
  instructionsOrg: string;
  instructionsOrgCustom: string;
  instructionsProj: string;
  instructionsTeam: string;
  instructionsExpertise: string;
};

export type StageNodeData = {
  process: ProcessId;
  title: string;
  owners: string[];
  work: LiveWork[];
  working: boolean;
  nodeClass: "Stage";
};

export type DutyNodeData = {
  label: string;
  detail: string;
  work: LiveWork[];
  working: boolean;
  nodeClass: "Duty";
};

export type RootNodeData = { label: string };

export type PovNode = Node<AgentNodeData | StageNodeData | DutyNodeData | RootNodeData>;

const GAP_X = 28;
const GAP_Y = 36;
const COLS = 3;

function edge(source: string, target: string, hot = false): Edge {
  return {
    id: `${source}-${target}`,
    source,
    target,
    type: "floating",
    animated: hot,
    label: "reports-to",
    data: { relationship: "reports-to" },
    style: hot ? { stroke: "#00e5ff", strokeWidth: 2 } : { stroke: "rgba(168, 206, 255, 0.62)", strokeWidth: 1 },
  };
}

function agentData(engineer: Engineer, work: LiveWork[]): AgentNodeData {
  const mine = workForAgent(engineer, work);
  return {
    engineerId: engineer.id,
    name: engineer.name,
    duty: engineer.description,
    kinds: engineer.kinds,
    stages: stagesForAgent(engineer.id),
    source: engineer.source,
    work: mine,
    working: mine.length > 0,
    nodeClass: "AI Agent",
    idNumber: engineer.idNumber || engineer.id,
    picture: engineer.picture || "",
    createdBy: engineer.createdBy || (engineer.source === "hired" ? "person" : "A.I.D plugin"),
    updatedAt: engineer.updatedAt || "",
    skills: engineer.skills?.length ? engineer.skills : (engineer.description ? [engineer.description] : []),
    tools: engineer.tools || [],
    model: engineer.model || "inherit-parent",
    instructionsOrg: engineer.instructionsOrg || "",
    instructionsOrgCustom: engineer.instructionsOrgCustom || "",
    instructionsProj: engineer.instructionsProj || "",
    instructionsTeam: engineer.instructionsTeam || "",
    instructionsExpertise: engineer.instructionsExpertise || engineer.instructions || "",
  };
}

function placeRow<T>(
  items: T[],
  y: number,
  width: number,
  cols: number,
  make: (item: T, x: number, y: number) => PovNode,
): { nodes: PovNode[]; nextY: number } {
  const nodes: PovNode[] = [];
  items.forEach((item, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    nodes.push(make(item, col * (width + GAP_X), y + row * (AGENT_H + GAP_Y)));
  });
  const rows = Math.max(1, Math.ceil(items.length / cols));
  return { nodes, nextY: y + rows * (AGENT_H + GAP_Y) };
}

export function povToFlow(
  pov: ChartPov,
  engineers: Engineer[],
  issues: Issue[],
): { nodes: PovNode[]; edges: Edge[] } {
  const work = liveWorkFromIssues(issues);
  const nodes: PovNode[] = [];
  const edges: Edge[] = [];
  const rootId = "org-aid";

  if (pov === "ai") {
    const width = COLS * AGENT_W + (COLS - 1) * GAP_X;
    nodes.push({
      id: rootId,
      type: "povRoot",
      position: { x: Math.max(0, (width - ROOT_W) / 2), y: 0 },
      data: { label: "A.I.D" },
      style: { width: ROOT_W, height: ROOT_H },
    });
    const placed = placeRow(engineers, ROOT_H + GAP_Y, AGENT_W, COLS, (engineer, x, y) => ({
      id: `agent-${engineer.id}`,
      type: "povAgent",
      position: { x, y },
      data: agentData(engineer, work),
      style: { width: AGENT_W, height: AGENT_H },
    }));
    nodes.push(...placed.nodes);
    for (const engineer of engineers) {
      const mine = workForAgent(engineer, work);
      edges.push(edge(rootId, `agent-${engineer.id}`, mine.length > 0));
    }
    return { nodes, edges };
  }

  if (pov === "responsibility") {
    const duties = allDuties().filter((duty) => duty.agents.some((id) => engineers.some((eng) => eng.id === id)));
    const claimed = new Set(duties.flatMap((duty) => duty.agents));
    const extra = engineers.filter((engineer) => !claimed.has(engineer.id));
    if (extra.length) {
      duties.push({
        id: "duty-hired",
        label: "Hired",
        detail: "Added engineers",
        agents: extra.map((engineer) => engineer.id),
      });
    }
    const width = COLS * (AGENT_W + GAP_X);
    nodes.push({
      id: rootId,
      type: "povRoot",
      position: { x: Math.max(0, (width - ROOT_W) / 2), y: 0 },
      data: { label: "A.I.D" },
      style: { width: ROOT_W, height: ROOT_H },
    });
    let y = ROOT_H + GAP_Y;
    for (let start = 0; start < duties.length; start += COLS) {
      const row = duties.slice(start, start + COLS);
      const rowAgents = Math.max(1, ...row.map((duty) => duty.agents.filter((id) => engineers.some((eng) => eng.id === id)).length));
      row.forEach((duty, col) => {
        const x = col * (AGENT_W + GAP_X) + (AGENT_W - DUTY_W) / 2;
        const dutyWork = workForDuty(duty, work);
        nodes.push({
          id: duty.id,
          type: "povDuty",
          position: { x, y },
          data: { label: duty.label, detail: duty.detail, work: dutyWork, working: dutyWork.length > 0, nodeClass: "Duty" },
          style: { width: DUTY_W, height: DUTY_H },
        });
        edges.push(edge(rootId, duty.id, dutyWork.length > 0));
        duty.agents.forEach((agentId, agentIndex) => {
          const engineer = engineers.find((item) => item.id === agentId);
          if (!engineer) return;
          const nodeId = `${duty.id}-${engineer.id}`;
          nodes.push({
            id: nodeId,
            type: "povAgent",
            position: { x: col * (AGENT_W + GAP_X), y: y + DUTY_H + GAP_Y + agentIndex * (AGENT_H + 16) },
            data: agentData(engineer, work),
            style: { width: AGENT_W, height: AGENT_H },
          });
          edges.push(edge(duty.id, nodeId, dutyWork.length > 0));
        });
      });
      y += DUTY_H + GAP_Y + rowAgents * (AGENT_H + 16) + GAP_Y;
    }
    return { nodes, edges };
  }

  const stageCols = 5;
  const width = stageCols * (STAGE_W + GAP_X);
  nodes.push({
    id: rootId,
    type: "povRoot",
    position: { x: Math.max(0, (width - ROOT_W) / 2), y: 0 },
    data: { label: "A.I.D" },
    style: { width: ROOT_W, height: ROOT_H },
  });
  PROCESS_ORDER.forEach((process, index) => {
    const col = index % stageCols;
    const row = Math.floor(index / stageCols);
    const x = col * (STAGE_W + GAP_X);
    const y = ROOT_H + GAP_Y + row * (STAGE_H + AGENT_H * 2 + GAP_Y * 3);
    const stageWork = workForProcess(process, work);
    const stageId = `stage-${process}`;
    nodes.push({
      id: stageId,
      type: "povStage",
      position: { x, y },
      data: {
        process,
        title: PROCESS_TITLES[process],
        owners: PROCESS_OWNERS[process],
        work: stageWork,
        working: stageWork.length > 0,
        nodeClass: "Stage",
      },
      style: { width: STAGE_W, height: STAGE_H },
    });
    edges.push(edge(rootId, stageId, stageWork.length > 0));
    PROCESS_OWNERS[process].forEach((agentId, agentIndex) => {
      const engineer = engineers.find((item) => item.id === agentId);
      if (!engineer) return;
      const nodeId = `${stageId}-${engineer.id}`;
      nodes.push({
        id: nodeId,
        type: "povAgent",
        position: { x: x + (STAGE_W - AGENT_W) / 2, y: y + STAGE_H + GAP_Y + agentIndex * (AGENT_H + 16) },
        data: agentData(engineer, work),
        style: { width: AGENT_W, height: AGENT_H },
      });
      edges.push(edge(stageId, nodeId, stageWork.length > 0));
    });
  });

  const support = engineers.filter((engineer) => stagesForAgent(engineer.id).length === 0);
  const supportY = ROOT_H + GAP_Y + 2 * (STAGE_H + AGENT_H * 2 + GAP_Y * 3);
  support.forEach((engineer, index) => {
    const nodeId = `agent-${engineer.id}`;
    nodes.push({
      id: nodeId,
      type: "povAgent",
      position: { x: index * (AGENT_W + GAP_X), y: supportY },
      data: agentData(engineer, work),
      style: { width: AGENT_W, height: AGENT_H },
    });
    edges.push(edge(rootId, nodeId, workForAgent(engineer, work).length > 0));
  });
  return { nodes, edges };
}

export function dutiesLabel(engineerId: string): string {
  return dutiesForAgent(engineerId)
    .map((duty) => duty.label)
    .join(" · ");
}
