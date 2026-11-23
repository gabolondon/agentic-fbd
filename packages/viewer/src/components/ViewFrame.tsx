import { memo } from 'react';
import { BaseEdge, getStraightPath, Handle, Position, type EdgeProps, type NodeProps } from '@xyflow/react';
import type { OpensFlowEdge } from '../layout/page.ts';
import type { ViewFlowNode } from './nodes.tsx';

// A view of the page drawn as a frame on the canvas (design spec §5.2): its name above it, the
// handle to drag it by; the subject's intent and scope in the header of the top-level frame.

const VIEW_ICON = { top: '#', group: '#', type: '◆' } as const;

export const ViewFrameNode = memo(function ViewFrameNode({ data }: NodeProps<ViewFlowNode>) {
  const pv = data.pageView;
  const top = pv.kind === 'top';
  return (
    <div className={`lb-view lb-view-${pv.kind}${data.current ? ' lb-view-current' : ''}`}>
      <div className="lb-view-name" title={pv.label}>
        <span className="lb-view-icon">{VIEW_ICON[pv.kind]}</span>
        <span className="lb-view-label">{pv.label}</span>
      </div>
      {top && (data.intent || data.scope) && (
        <div className="lb-view-header">
          {data.intent && (
            <p className="lb-view-intent" title={data.intent}>
              {data.intent}
            </p>
          )}
          {data.scope && (
            <p className="lb-view-scope" title={data.scope}>
              Scope · {data.scope}
            </p>
          )}
        </div>
      )}
      <Handle type="target" id="opens" position={Position.Top} className="lb-handle-opens" isConnectable={false} />
    </div>
  );
});

/** A faint dashed line from a closed box to the frame of the view it opens. */
export const OpensEdge = memo(function OpensEdge({ sourceX, sourceY, targetX, targetY }: EdgeProps<OpensFlowEdge>) {
  const [path] = getStraightPath({ sourceX, sourceY, targetX, targetY });
  return <BaseEdge path={path} className="lb-opens" interactionWidth={0} />;
});
