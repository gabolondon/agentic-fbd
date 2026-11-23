import type { Detail, LogicDoc } from '../format.ts';
import { effectiveScope, type ViewMode } from './effective.ts';
import { buildView, resolvePath, type ViewModel, type ViewPath } from './index.ts';

// The page of a diagram (design spec §5.1): every view of one file, the frames of the canvas.

export type PageViewKind = 'top' | 'group' | 'type';

export interface PageView {
  /** `""` for the top level, the group path for a group, `type:<T>` or `type:<T>/<group>` inside a block type. */
  key: string;
  kind: PageViewKind;
  /** top: the subject's title; group: the group's label; type: the block type's label. */
  label: string;
  /** The path buildView was called with. */
  path: ViewPath;
  /** The view whose closed box opens this one; null for 'top' and 'type'. */
  parent: string | null;
  /** The view node id of that closed box in `parent`; null for 'top' and 'type'. */
  opener: string | null;
  /** Where Esc and ↑ Parent go by default: `parent`, or for a 'type' view the view of its first instance. */
  back: string | null;
  /** Set on 'type' views and on views inside a type body. */
  typeName?: string;
  view: ViewModel;
}

export interface Page {
  mode: ViewMode;
  detail: Detail;
  views: PageView[];
}

/** The views of a file: the top level, its closed groups depth-first, then one view per block type met. */
export function buildPage(doc: LogicDoc, mode: ViewMode = 'after', options: { detail?: Detail } = {}): Page {
  const views: PageView[] = [];
  const typesMet = new Set<string>();
  const typeQueue: { typeName: string; path: ViewPath; back: string }[] = [];

  const visit = (entry: Omit<PageView, 'view'>): void => {
    const view = buildView(doc, entry.path, mode, { detail: options.detail });
    const self: PageView = { ...entry, view };
    views.push(self);
    // Children are entered as `enter` in the viewer does: a group root is replaced, an instance extended.
    const base = view.rootGroup !== undefined ? view.path.slice(0, -1) : view.path;
    const eff = effectiveScope(doc, view.scope, mode);
    for (const n of view.nodes) {
      if (n.type === 'box' && n.enterable && !n.unexplored) {
        const path = [...base, n.id];
        // Only a group that roots a view opens one (an empty group is drawn as a box but does
        // not resolve), and no key is visited twice.
        if (resolvePath(doc, path, mode).path.length !== path.length) continue;
        const key = viewKeyOf(doc, path, mode);
        if (views.some((v) => v.key === key)) continue;
        visit({ key, kind: 'group', label: n.label, path, parent: self.key, opener: n.id, back: self.key, typeName: entry.typeName });
      } else if (n.kind === 'instance' && n.enterable) {
        const typeName = eff.byId.get(n.id)?.node.of;
        if (typeName === undefined || typesMet.has(typeName)) continue;
        typesMet.add(typeName);
        typeQueue.push({ typeName, path: [...base, n.id], back: self.key });
      }
    }
  };

  visit({ key: '', kind: 'top', label: doc.subject.title, path: [], parent: null, opener: null, back: null });
  // The queue grows while it is read: a type body can meet further types.
  for (const { typeName, path, back } of typeQueue) {
    const label = doc.blockTypes?.[typeName]?.label ?? typeName;
    visit({ key: `type:${typeName}`, kind: 'type', label, path, parent: null, opener: null, back, typeName });
  }
  return { mode, detail: views[0]!.view.detail, views };
}

/** The key a path would have as a view, after resolvePath. It does not check that the view exists. */
export function viewKeyOf(doc: LogicDoc, path: ViewPath, mode: ViewMode = 'after'): string {
  const resolved = resolvePath(doc, path, mode);
  if (resolved.scope === '') return resolved.path.join('/');
  return resolved.rootGroup === undefined ? `type:${resolved.scope}` : `type:${resolved.scope}/${resolved.rootGroup}`;
}

/** The view that shows `path`: its own view, the view drawing it inline, or the top level. */
export function viewForPath(page: Page, doc: LogicDoc, path: ViewPath): { view: string; inline?: string } {
  const key = viewKeyOf(doc, path, page.mode);
  if (page.views.some((v) => v.key === key)) return { view: key };
  const { scope, rootGroup } = resolvePath(doc, path, page.mode);
  if (rootGroup !== undefined) {
    const holder = page.views.find((v) => v.view.scope === scope && v.view.nodes.some((n) => n.type === 'frame' && n.id === rootGroup));
    if (holder) return { view: holder.key, inline: rootGroup };
  }
  return { view: '' };
}

/** The view and view node that show node `id` of `scope`, or its nearest drawn ancestor group. */
export function findOnPage(page: Page, doc: LogicDoc, scope: string, id: string): { view: string; node: string } | undefined {
  const byId = effectiveScope(doc, scope, page.mode).byId;
  const seen = new Set<string>();
  for (let cur: string | undefined = id; cur !== undefined && !seen.has(cur); cur = byId.get(cur)?.parent) {
    seen.add(cur);
    for (const v of page.views) {
      if (v.view.scope !== scope) continue;
      const node = v.view.nodes.find((n) => n.ref?.id === cur);
      if (node) return { view: v.key, node: node.id };
    }
  }
  return undefined;
}

/** A node's key in the form risk refs use. */
export function refKey(scope: string, id: string): string {
  return scope ? `${scope}/${id}` : id;
}
