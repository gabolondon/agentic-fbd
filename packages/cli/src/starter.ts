import type { Detail, LogicDoc, Ports } from '@agentic-fbd/core';

/** Every text in a starter begins with this marker, so a model sees where to write. `validate` rejects it. */
export const PLACEHOLDER = 'TODO';

/**
 * A small valid diagram to start from. Block and wire ids are fixed; every text is a placeholder.
 * `id` becomes the subject id, so it must be a valid id (no ".", "/" or spaces).
 * `detail` picks the level of an `understand` starter; `overview` is always `story`.
 */
export function starterDoc(shape: 'understand' | 'overview', id = 'subject', detail: Detail = 'full'): LogicDoc {
  const level: Detail = shape === 'overview' ? 'story' : detail;
  const subject = {
    id,
    title: `${PLACEHOLDER}: name of the feature or flow`,
    intent: `${PLACEHOLDER}: what this diagram should help you understand or decide`,
    mode: 'understand' as const,
    detail: level,
  };
  // A story has no ports; flow types every port `any`; full names the real type.
  const port = (): Ports => ({ value: level === 'flow' ? 'any' : 'string' });
  const ports = (inputs: boolean, outputs: boolean): { inputs?: Ports; outputs?: Ports } =>
    level === 'story' ? {} : { ...(inputs ? { inputs: port() } : {}), ...(outputs ? { outputs: port() } : {}) };
  // Story wires join blocks; flow and full wires join ports.
  const end = (node: string): string => (level === 'story' ? node : `${node}.value`);
  const chain = (ids: string[]): LogicDoc['wires'] =>
    ids.slice(1).map((to, i) => ({ id: `w${i + 1}`, from: end(ids[i]!), to: end(to) }));

  const start = {
    id: 'start',
    kind: 'trigger' as const,
    label: `${PLACEHOLDER}: what starts this flow`,
    desc: `${PLACEHOLDER}: who or what triggers it, and when`,
    source: 'user' as const,
    ...ports(false, true),
  };
  const done = {
    id: 'done',
    kind: 'result' as const,
    label: `${PLACEHOLDER}: what the flow produces`,
    desc: `${PLACEHOLDER}: where the outcome goes or what the caller sees`,
    ...ports(true, false),
  };

  if (shape === 'understand') {
    return {
      version: '0.2',
      subject,
      nodes: [
        start,
        {
          id: 'step',
          kind: 'function',
          label: `${PLACEHOLDER}: what this step does`,
          desc: `${PLACEHOLDER}: what the step does, in one or two sentences`,
          // A story stops at what a block does; how it works starts at flow.
          ...(level === 'story' ? {} : { logic: [`${PLACEHOLDER}: first thing the step does`, `${PLACEHOLDER}: next thing the step does`] }),
          ...ports(true, true),
          // A story points at the code where flow and full describe ports.
          ...(level === 'story' ? { code: { file: `${PLACEHOLDER}: path of the file this step lives in` } } : {}),
        },
        done,
      ],
      wires: chain(['start', 'step', 'done']),
    };
  }

  const system = (name: string, label: string): LogicDoc['nodes'][number] => ({
    id: name,
    kind: 'group',
    label: `${PLACEHOLDER}: ${label}`,
    desc: `${PLACEHOLDER}: what this system or module is responsible for`,
    explored: false,
    ref: `${PLACEHOLDER}: its folder, for example apps/api/`,
  });
  return {
    version: '0.2',
    subject,
    nodes: [start, system('system-a', 'first system or module'), system('system-b', 'second system or module'), done],
    wires: chain(['start', 'system-a', 'system-b', 'done']),
  };
}
