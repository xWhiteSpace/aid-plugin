import type { Engineer, Issue } from "../types";
import type { FlowCommand } from "./chartActions";
import { TeamChart } from "./TeamChart";

type Props = {
  engineers?: Engineer[];
  issues: Issue[];
  owner: string;
  repo: string;
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onEdit?: (engineerId: string) => void;
  onTag: (label: string) => void;
  flowCommand?: FlowCommand | null;
  flowTick?: number;
  interactive?: boolean;
};

export function OrgChart({
  engineers = [],
  issues,
  owner,
  repo,
  selectedId,
  onSelect,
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
      defaultPov="stage"
      selectedEngineer={selectedId}
      onSelectEngineer={(id) => onSelect(id)}
      onEdit={onEdit || (() => undefined)}
      onTag={onTag}
      flowCommand={flowCommand}
      flowTick={flowTick}
      interactive={interactive}
    />
  );
}
