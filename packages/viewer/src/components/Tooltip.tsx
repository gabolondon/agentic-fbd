import { describeType, type Detail, type LogicDoc, type ViewEdge } from '@agentic-fbd/core';

export interface TooltipState {
  edge: ViewEdge;
  x: number;
  y: number;
}

const COMPAT_TEXT: Record<string, string> = {
  warning: 'Fits by shape, but the types differ in meaning.',
  error: 'Incompatible types.',
};

/** Below Full a wire shows no type: no name, no shape, no compatibility line (spec §4.7). */
export function EdgeTooltip({ tip, doc, detail }: { tip: TooltipState; doc: LogicDoc; detail: Detail }) {
  const { edge } = tip;
  const typed = detail === 'full';
  const types = doc.types ?? {};
  const shape = edge.type === undefined ? 'type unknown' : describeType(edge.type, types);
  const name = edge.type === undefined ? '' : typeof edge.type === 'string' ? edge.type : '';
  return (
    <div className="lb-tooltip" style={{ left: tip.x + 14, top: tip.y + 12 }} role="tooltip">
      {typed && name && <div className="lb-tooltip-title">{name}</div>}
      {typed && <code>{shape}</code>}
      {edge.op && <div className="lb-tooltip-muted">{edge.op === 'write' ? 'writes' : 'reads'} state</div>}
      {edge.ghost && <div className="lb-tooltip-removed">Removed by this change</div>}
      {typed && COMPAT_TEXT[edge.compat] && <div className={`lb-tooltip-compat lb-compat-${edge.compat}`}>{COMPAT_TEXT[edge.compat]}</div>}
      <div className="lb-tooltip-muted">
        {edge.from} → {edge.to}
        {edge.wireIds.length > 1 ? ` (+${edge.wireIds.length - 1} more)` : ''}
      </div>
    </div>
  );
}
