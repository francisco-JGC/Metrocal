import { useCallback } from 'react';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type NodeProps,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { cn } from '@/lib/utils';
import type { MethodNodeData } from '../hooks/use-method-graph';
import type { Edge } from '@xyflow/react';

const ROLE_STYLE: Record<string, string> = {
  input: 'border-sky-400 bg-sky-50 dark:bg-sky-950',
  constant: 'border-slate-400 bg-slate-50 dark:bg-slate-900',
  intermediate: 'border-amber-400 bg-amber-50 dark:bg-amber-950',
  result: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950',
};

/** Nodo del grafo: una variable del motor, coloreada por su papel. */
function VariableNode({ data, selected }: NodeProps<Node<MethodNodeData>>) {
  const { variable, qualified } = data;
  return (
    <div
      className={cn(
        'rounded-md border-2 px-2 py-1 font-mono text-[11px] shadow-sm',
        ROLE_STYLE[variable.role] ?? 'border-border bg-card',
        selected && 'ring-primary ring-2',
      )}
      title={variable.formula ?? 'entrada capturada'}
    >
      <Handle type="target" position={Position.Left} className="!bg-muted-foreground" />
      <span>{qualified}</span>
      <Handle type="source" position={Position.Right} className="!bg-muted-foreground" />
    </div>
  );
}

const nodeTypes = { variable: VariableNode };

export interface MethodFlowProps {
  nodes: Node<MethodNodeData>[];
  edges: Edge[];
  onSelect: (qualified: string) => void;
}

/**
 * Representación visual del grafo de dependencias del método. Las aristas son
 * las dependencias reales que ordenan la ejecución en el motor.
 */
export function MethodFlow({ nodes, edges, onSelect }: MethodFlowProps) {
  const handleClick = useCallback(
    (_: unknown, node: Node<MethodNodeData>) => onSelect(node.id),
    [onSelect],
  );
  return (
    <div className="border-border h-[520px] rounded-md border">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodeClick={handleClick}
        fitView
        minZoom={0.05}
        nodesConnectable={false}
        nodesDraggable
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <MiniMap pannable zoomable />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
