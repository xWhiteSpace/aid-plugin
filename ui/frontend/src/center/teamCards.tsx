import { Handle, Position } from "@xyflow/react";
import { formatStamp, portraitHue, portraitInitials } from "../org/agentCard";
import type { AgentNodeData } from "../org/povLayout";
import type { RosterAgentData } from "../org/teamLayout";
import { NodeTag } from "./chartActions";

function workLine(work: { issueNumber: number; title: string }[]): string {
  const first = work[0];
  if (!first) return "";
  return work.length > 1 ? `#${first.issueNumber} +${work.length - 1}` : `#${first.issueNumber} ${first.title}`;
}

export function AgentPortrait({ data }: { data: Pick<AgentNodeData, "name" | "engineerId" | "picture"> }) {
  if (data.picture) {
    return <img className="id-portrait" src={data.picture} alt="" />;
  }
  return (
    <div className="id-portrait" style={{ background: `hsl(${portraitHue(data.engineerId)} 42% 32%)` }} aria-hidden="true">
      {portraitInitials(data.name)}
    </div>
  );
}

export function TeamRootNode({ data, selected }: { data: { label: string }; selected?: boolean }) {
  return (
    <div className={`team-node team-root${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={Position.Top} />
      {data.label}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

export function TeamDeptNode({ data, selected }: { data: { label: string }; selected?: boolean }) {
  return (
    <div className={`team-node team-dept${selected ? " selected" : ""}`}>
      <NodeTag label={data.label} />
      <Handle type="target" position={Position.Top} />
      {data.label}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

export function TeamAgentNode({ data, selected }: { data: RosterAgentData; selected?: boolean }) {
  return (
    <div className={`team-node team-agent${selected ? " selected" : ""}${data.working ? " working" : ""}`} aria-selected={selected}>
      <div className="id-card-motion">
        <NodeTag label={data.name} />
        <Handle type="target" position={Position.Top} />
        <div className="id-card-head">
          <AgentPortrait data={data} />
          <div className="id-card-who">
            <div className="team-agent-name">{data.name}</div>
            <div className="id-card-id">ID {data.idNumber}</div>
            <div className="id-card-class">{data.nodeClass}</div>
          </div>
        </div>
        <div className="team-agent-duty">{data.duty || data.engineerId}</div>
        <div className="team-agent-meta">
          {data.kinds.map((kind) => (
            <span key={kind} className="kind-pill">{kind}</span>
          ))}
          <span className="kind-pill">{data.source === "hired" ? "Hired" : "Plugin"}</span>
          <span className="kind-pill">{data.model}</span>
        </div>
        {data.working ? <div className="team-agent-work">{workLine(data.work)}</div> : <div className="team-agent-idle">Idle</div>}
        <Handle type="source" position={Position.Bottom} />
      </div>
    </div>
  );
}

function ContractBlock({ label, text }: { label: string; text: string }) {
  return (
    <section className="id-contract">
      <h3>{label}</h3>
      <p>{text.trim() || `No ${label.toLowerCase()} rules`}</p>
    </section>
  );
}

export function TeamAgentDrawer({ data, onEdit }: { data: AgentNodeData; onEdit: (engineerId: string) => void }) {
  return (
    <div className="id-card-full">
      <div className="id-card-head">
        <AgentPortrait data={data} />
        <div className="id-card-who">
          <p className="team-agent-name">{data.name}</p>
          <p className="id-card-id">ID {data.idNumber}</p>
          <p className="id-card-class">{data.nodeClass}</p>
        </div>
      </div>
      <p>Created by {data.createdBy}</p>
      <p>Last updated {formatStamp(data.updatedAt)}</p>
      <p>{data.duty || "No description"}</p>
      <p>Kind {data.kinds.join(" · ") || "No V-model kinds"}</p>
      <p>Source {data.source === "hired" ? "Hired" : "Plugin"}</p>
      <p>Model {data.model}</p>
      <p>Skills {data.skills.join(" · ") || "No skills"}</p>
      <p>Tools {data.tools.join(" · ") || "No confirmed tools"}</p>
      <p>{data.stages.length ? data.stages.join(" · ") : "Support"}</p>
      {data.work.length ? (
        <ul className="chart-work-list">
          {data.work.map((row) => (
            <li key={row.issueNumber}>#{row.issueNumber} {row.title}</li>
          ))}
        </ul>
      ) : (
        <p>Idle</p>
      )}
      <ContractBlock label="Org" text={data.instructionsOrg} />
      <ContractBlock label="Org custom" text={data.instructionsOrgCustom} />
      <ContractBlock label="Project" text={data.instructionsProj} />
      <ContractBlock label="Team" text={data.instructionsTeam} />
      <section className="id-contract">
        <h3>Known expertise</h3>
        <p>{data.instructionsExpertise.trim() || "No known expertise"}</p>
      </section>
      <button type="button" className="secondary" onClick={() => onEdit(data.engineerId)}>
        Edit engineer
      </button>
    </div>
  );
}
