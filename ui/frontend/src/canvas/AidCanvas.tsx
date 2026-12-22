import type { ReactNode } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
  type ReactFlowProps,
} from "@xyflow/react";

export const CANVAS_EDGE_STROKE = "#6cb6ff";

type Props<NodeType extends Node = Node, EdgeType extends Edge = Edge> = ReactFlowProps<
  NodeType,
  EdgeType
> & {
  children?: ReactNode;
};

export function AidCanvas<NodeType extends Node = Node, EdgeType extends Edge = Edge>({
  children,
  panOnScroll = true,
  ...props
}: Props<NodeType, EdgeType>) {
  return (
    <ReactFlow<NodeType, EdgeType> {...props} forceColorMode="dark" panOnScroll={panOnScroll}>
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable />
      {children}
    </ReactFlow>
  );
}
