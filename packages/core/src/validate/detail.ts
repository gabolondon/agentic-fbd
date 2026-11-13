import { detailOf, STORY_MAX_BLOCKS } from '../detail.ts';
import type { LogicDoc, LogicNode, Ports } from '../format.ts';
import { isAny } from '../types/compat.ts';
import type { Issue } from './issues.ts';

/** Kinds that point at code a story reader may want to open. */
const NEEDS_CODE = new Set(['function', 'group', 'external']);

/** Up to six ids, then how many more: keeps a notice to one readable line. */
export function listIds(ids: string[]): string {
  return ids.length > 6 ? `${ids.slice(0, 6).join(', ')} and ${ids.length - 6} more` : ids.join(', ');
}

/** The notices that depend on the file's detail level (design spec §4.3). */
export function checkDetail(doc: LogicDoc): Issue[] {
  const detail = detailOf(doc);
  const issues: Issue[] = [];
  if (detail === 'story') {
    checkLevelSize(doc, issues);
    checkAboveDetail(doc, issues);
    checkMissingCode(doc, issues);
  } else if (detail === 'full') {
    checkUntypedPorts(doc, issues);
  }
  return issues;
}

/** A story level (the top level, or the children of one group) shows at most a dozen blocks. */
function checkLevelSize(doc: LogicDoc, issues: Issue[]): void {
  const counts = new Map<string, number>();
  for (const n of doc.nodes) {
    if (n.kind === 'pin') continue;
    const level = n.parent ?? '';
    counts.set(level, (counts.get(level) ?? 0) + 1);
  }
  for (const [level, count] of counts) {
    if (count <= STORY_MAX_BLOCKS) continue;
    const where = level === '' ? 'the top level' : `group "${level}"`;
    issues.push({
      level: 'notice',
      code: 'too-many-blocks',
      path: level,
      message: `${where} has ${count} blocks; a story level shows at most ${STORY_MAX_BLOCKS}`,
      hint: 'move related blocks into an unexplored group so each level keeps 12 or fewer',
    });
  }
}

/** Types, reusable blocks and ports other than a decision's branches belong to flow or full. */
function checkAboveDetail(doc: LogicDoc, issues: Issue[]): void {
  const found: string[] = [];
  const paths: string[] = [];
  const add = (what: string, path: string): void => {
    found.push(what);
    paths.push(path);
  };
  if (Object.keys(doc.types ?? {}).length) add('types', 'types');
  if (Object.keys(doc.typeInfo ?? {}).length) add('typeInfo', 'typeInfo');
  if (Object.keys(doc.blockTypes ?? {}).length) add('blockTypes', 'blockTypes');
  for (const n of doc.nodes) {
    if (Object.keys(n.inputs ?? {}).length) add(`inputs on ${n.id}`, n.id);
    if (n.kind !== 'decision' && Object.keys(n.outputs ?? {}).length) add(`outputs on ${n.id}`, n.id);
  }
  if (!found.length) return;
  issues.push({
    level: 'notice',
    code: 'above-detail',
    path: paths[0]!,
    message: `this story file holds content above its level: ${listIds(found)}`,
    hint: 'remove it, or raise "subject.detail" to "flow"',
  });
}

/** A story still points at the code: each function, group and external names a file or a folder. */
function checkMissingCode(doc: LogicDoc, issues: Issue[]): void {
  const ids = doc.nodes.filter((n) => NEEDS_CODE.has(n.kind) && n.code === undefined && n.ref === undefined).map((n) => n.id);
  if (!ids.length) return;
  issues.push({
    level: 'notice',
    code: 'missing-code',
    path: ids[0]!,
    message: `${ids.length} block(s) have no "code" or "ref" (where it lives in the repo): ${listIds(ids)}`,
    hint: 'add "code" (a file) or "ref" (a folder) to each so the reader can find it',
  });
}

/** In a full file every port names its type; `any` is a placeholder left from a lower level. */
function checkUntypedPorts(doc: LogicDoc, issues: Issue[]): void {
  const ports: string[] = [];
  const scan = (prefix: string, owner: string, list: Ports | undefined): void => {
    for (const [port, type] of Object.entries(list ?? {})) if (isAny(type)) ports.push(`${prefix}${owner}.${port}`);
  };
  const visit = (nodes: LogicNode[], prefix: string): void => {
    for (const n of nodes) {
      scan(prefix, n.id, n.inputs);
      scan(prefix, n.id, n.outputs);
    }
  };
  visit(doc.nodes, '');
  for (const [name, type] of Object.entries(doc.blockTypes ?? {})) {
    scan('', name, type.inputs);
    scan('', name, type.outputs);
    visit(type.body?.nodes ?? [], `${name}/`);
  }
  if (!ports.length) return;
  issues.push({
    level: 'notice',
    code: 'untyped-port',
    path: ports[0]!.split('.')[0]!,
    message: `${ports.length} port(s) are typed "any": ${listIds(ports)}`,
    hint: 'replace "any" with the type each port really carries',
  });
}
