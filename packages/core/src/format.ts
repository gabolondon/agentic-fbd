// TypeScript model of the agentic-fbd file format (design spec §5).

/** A type expression: a string ("number", "Answer[]", "Record<K, V>", "'option'")
 *  or an object (a struct, or a union written as { oneOf: [...] }). */
export type TypeExpr = string | { oneOf: TypeExpr[] } | { [field: string]: TypeExpr };

export type Ports = Record<string, TypeExpr>;

export type Change = 'existing' | 'new' | 'modified' | 'removed';

export type NodeKind =
  | 'trigger'
  | 'function'
  | 'state'
  | 'decision'
  | 'external'
  | 'result'
  | 'group'
  | 'instance'
  | 'pin';

export type TriggerSource = 'user' | 'schedule' | 'http' | 'agent' | 'system';

export interface CodeRef {
  file: string;
  symbol?: string;
}

export interface NodeBefore {
  label?: string;
  desc?: string;
  inputs?: Ports;
  outputs?: Ports;
  code?: CodeRef;
  parent?: string;
  valueType?: TypeExpr;
  /** trigger only */
  source?: TriggerSource;
  context?: Record<string, unknown>;
}

/** A short guide to how a block works: one paragraph, or ordered steps. */
export type LogicGuide = string | string[];

export interface LogicNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** What the block does, in one or two sentences. */
  desc?: string;
  /** How it works inside, as a basic guide for the reader. */
  logic?: LogicGuide;
  parent?: string;
  inputs?: Ports;
  outputs?: Ports;
  code?: CodeRef;
  ref?: string;
  change?: Change;
  changeNote?: string;
  before?: NodeBefore;
  /** trigger only */
  source?: TriggerSource;
  context?: Record<string, unknown>;
  /** state only */
  valueType?: TypeExpr;
  /** state only: where the data lives and how long it lasts, e.g. "Zustand store · lost on reload". */
  store?: string;
  /** instance only */
  of?: string;
  /** group only; false marks an unexplored group */
  explored?: boolean;
  /** Another diagram in the same folder that explains this block: "file.logic.json[#node-id]". */
  see?: string;
  /** A request left for the agent in the viewer. Not a change: the agent deletes it once done. */
  note?: string;
}

export type WireOp = 'read' | 'write';

/** How the viewer draws a wire: a line, or a pair of labeled connectors. Omitted: automatic. */
export type WireDraw = 'line' | 'label';

export interface WireBefore {
  from?: string;
  to?: string;
  op?: WireOp;
}

export interface Wire {
  id: string;
  from: string;
  to: string;
  change?: Change;
  op?: WireOp;
  draw?: WireDraw;
  before?: WireBefore;
  /** A request left for the agent in the viewer. */
  note?: string;
}

export interface Body {
  nodes: LogicNode[];
  wires: Wire[];
}

export interface BlockTypeBefore {
  label?: string;
  desc?: string;
  inputs?: Ports;
  outputs?: Ports;
  code?: CodeRef;
}

export interface BlockType {
  label: string;
  desc?: string;
  logic?: LogicGuide;
  inputs: Ports;
  outputs: Ports;
  code?: CodeRef;
  change?: Change;
  changeNote?: string;
  before?: BlockTypeBefore;
  body?: Body;
}

/** What a named type means and where it is defined in code. */
export interface TypeInfo {
  desc?: string;
  code?: CodeRef;
  /** Set when the type was changed in Design mode; `before` holds the old expression. */
  change?: 'modified';
  before?: TypeExpr;
}

export type Severity = 'high' | 'medium' | 'low';

export interface Risk {
  id: string;
  severity: Severity;
  status: 'open' | 'resolved';
  title: string;
  detail?: string;
  resolution?: string;
  refs: string[];
}

export type Mode = 'understand' | 'design';

/** How much a diagram shows: what happens, how it works, or what data moves. Absent means full. */
export type Detail = 'story' | 'flow' | 'full';

export interface Subject {
  id: string;
  title: string;
  intent: string;
  scope?: string;
  mode: Mode;
  focus?: string;
  detail?: Detail;
}

export interface LogicDoc {
  version: string;
  subject: Subject;
  types?: Record<string, TypeExpr>;
  /** Keyed by names in `types`. A separate map, so struct types keep any field names. */
  typeInfo?: Record<string, TypeInfo>;
  blockTypes?: Record<string, BlockType>;
  nodes: LogicNode[];
  wires: Wire[];
  risks?: Risk[];
}
