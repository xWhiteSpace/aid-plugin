import type { Engineer, Issue } from "../types";
import type { FlowCommand } from "./chartActions";
import { TeamChart } from "./TeamChart";

type Props = {
  engineers: Engineer[];
  issues: Issue[];
  owner: string;
  repo: string;
  selectedId?: string | null;
  onSelect: (engineerId: string) => void;
  onHire: () => void;
  onEdit: (engineerId: string) => void;
  onTag: (label: string) => void;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
};

export function AiTeam({
  engineers,
  issues,
  owner,
  repo,
  selectedId,
  onSelect,
  onHire,
  onEdit,
  onTag,
  flowCommand,
  flowTick,
  interactive,
}: Props) {
  return (
    <TeamChart
      engineers={engineers}
      issues={issues}
      owner={owner}
      repo={repo}
      defaultPov="ai"
      selectedEngineer={selectedId}
      onSelectEngineer={onSelect}
      onEdit={onEdit}
      onTag={onTag}
      onHire={onHire}
      flowCommand={flowCommand}
      flowTick={flowTick}
      interactive={interactive}
    />
  );
}
