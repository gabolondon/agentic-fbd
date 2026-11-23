import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  useReactFlow,
  useUpdateNodeInternals,
  type EdgeMouseHandler,
  type NodeChange,
  type NodeMouseHandler,
} from '@xyflow/react';
import {
  buildPage,
  buildView,
  clampDetail,
  detailOf,
  findOnPage,
  initialPath,
  LAYOUT_VERSION,
  layoutFileName,
  normalizeLayout,
  refKey,
  viewForPath,
  type Detail,
  type Edit,
  type LayoutFile,
  type LogicDoc,
  type Page,
  type Risk,
  type SavedPosition,
  type ViewModel,
  type ViewNode,
  type ViewPath,
} from '@agentic-fbd/core';
import type { Box, Point } from './layout/elk.ts';
import { fitFrames, snapToWires, snapshot } from './layout/arrange.ts';
import {
  canvasId,
  frameId,
  layoutPage,
  PLACE_STEP,
  placeFrames,
  TOP_HEADER_HEIGHT,
  toPageFlow,
  VIEW_PADDING,
  ViewLayoutCache,
  type LaidView,
  type PageFlow,
  type PageFlowEdge,
  type PageFlowNode,
} from './layout/page.ts';
import { readHash, writeHash, type Location } from './state/hash.ts';
import { frameUnder, PAGE_FIT, panToShow, VIEW_FIT } from './state/camera.ts';
import { useZoomStage, useZoomVariable } from './state/zoomStage.ts';
import { findNode, riskTarget } from './state/lookup.ts';
import { buildLayers, type LayerRow } from './state/layers.ts';
import { LeftBar } from './components/LeftBar.tsx';
import { HelpButton } from './components/HelpButton.tsx';
import { useDocument, type DocHandle } from './state/useDocument.ts';
import { nodeTypes, type LogicFlowNode, type ViewFlowNode } from './components/nodes.tsx';
import { edgeTypes, type LogicFlowEdge } from './components/TypedEdge.tsx';
import { SidePanel, type Panel } from './components/SidePanel.tsx';
import { EdgeTooltip, type TooltipState } from './components/Tooltip.tsx';
import { EditBar, type Saved } from './components/EditBar.tsx';
import { DetailDial } from './components/DetailDial.tsx';

export function App() {
  const [loc, setLoc] = useState<Location>(() => readHash());
  const state = useDocument(loc.file);
  return (
    <ReactFlowProvider>
      <Viewer state={state} loc={loc} setLoc={setLoc} />
    </ReactFlowProvider>
  );
}

/** What the camera last fitted: the whole page, one view, or nothing since the reader moved it. */
type CameraTarget = { type: 'page' } | { type: 'view'; key: string } | null;

/** Where to put the camera once a diagram is opened. */
type OpenRequest = { type: 'page' } | { type: 'path'; path: ViewPath } | { type: 'default' } | { type: 'node'; id: string };

/** The page on the canvas, with what dragging needs. */
interface CanvasFlow extends PageFlow {
  /** Each view as laid out (with its connector flags), keyed by view key. */
  views: Map<string, ViewModel>;
  /** How far each view's content has moved on the page since it was laid out: its routes follow. */
  offsets: Map<string, Point>;
  /** Frames placed by hand: from the layout file at the file's level, plus those dropped since. */
  hand: Record<string, SavedPosition>;
}

interface ViewerProps {
  state: DocHandle;
  loc: Location;
  setLoc: React.Dispatch<React.SetStateAction<Location>>;
}

function Viewer({ state, loc, setLoc }: ViewerProps) {
  const { doc } = state;
  const [panel, setPanel] = useState<Panel>(null);
  /** Canvas id of the block whose panel is open. */
  const [panelId, setPanelId] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [activeRisk, setActiveRisk] = useState<string | null>(null);
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [flow, setFlow] = useState<CanvasFlow | null>(null);
  const [target, setTargetState] = useState<CameraTarget>(null);
  /** The center of the screen in flow coordinates, after the last camera move. */
  const [center, setCenter] = useState<Point | null>(null);
  /** The diagram the view was set up for; null until the first one loads. */
  const startedFor = useRef<string | null>(null);
  /** Block to show once a linked diagram has loaded. */
  const pendingLink = useRef<string | null>(null);
  const openRequest = useRef<OpenRequest | null>(null);
  /** The PageFlow key the camera was last fitted for. */
  const lastFit = useRef<string | null>(null);
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const targetRef = useRef(target);
  targetRef.current = target;
  const stamp = useRef(0);
  const cacheRef = useRef<ViewLayoutCache | null>(null);
  cacheRef.current ??= new ViewLayoutCache();
  const canvasRef = useRef<HTMLDivElement>(null);
  // Far out the page is a map (spec §5.4); the zoom reaches CSS without re-rendering.
  const zoomStage = useZoomStage();
  useZoomVariable(canvasRef);
  /** Type view key → the view the reader double-clicked its instance in (where Esc goes back to). */
  const cameFrom = useRef(new Map<string, string>());
  /** The current view of the last page the camera was set up for: kept across a dial change. */
  const lastView = useRef<string | null>(null);
  const [arranged, setArranged] = useState(0);
  // Edits: the request for the agent after a save, shown for a while in the edit bar.
  const [saved, setSaved] = useState<Saved | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { fitView, getViewport, setViewport, setCenter: centerCamera, getNodesBounds, getInternalNode } = useReactFlow<PageFlowNode, PageFlowEdge>();
  const updateNodeInternals = useUpdateNodeInternals();

  /** Whether the side panel is open, and when it last opened (it narrows the canvas as it slides in). */
  const panelOpenRef = useRef(false);
  const panelOpenedAt = useRef(0);
  /** A pan waiting for the side panel to slide in; a camera fit cancels it. */
  const pendingPan = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setTarget = useCallback((t: CameraTarget) => {
    if (pendingPan.current !== null) clearTimeout(pendingPan.current);
    pendingPan.current = null;
    targetRef.current = t;
    setTargetState(t);
  }, []);

  // When a diagram loads: go to a linked block, or decide where the camera starts once the page is
  // laid out (the address on the very first load, else subject.focus or the whole page).
  useEffect(() => {
    if (!doc || startedFor.current === state.file) return;
    const first = startedFor.current === null;
    startedFor.current = state.file;
    cameFrom.current.clear();
    const link = pendingLink.current;
    pendingLink.current = null;
    // Another diagram starts at its own level: the dial choice is cleared.
    if (link) {
      openRequest.current = { type: 'node', id: link };
      setLoc((l) => ({ ...l, path: null, detail: undefined, explicit: true }));
    } else if (first && loc.explicit) {
      openRequest.current = loc.path === null ? { type: 'page' } : { type: 'path', path: loc.path };
    } else {
      openRequest.current = { type: 'default' };
      setLoc((l) => ({ ...l, path: null, mode: 'after', detail: first ? l.detail : undefined, explicit: true }));
    }
  }, [doc, state.file, loc.explicit, loc.path, setLoc]);

  const openedFile = state.files.find((f) => f.opened)?.file;

  const design = doc?.subject.mode === 'design';
  const mode = design ? loc.mode : 'after';
  const showChanges = design && mode === 'after';

  // The dial (spec §4.7): the level asked for in the address, never above the file's own.
  const fileDetail: Detail = doc ? detailOf(doc) : 'full';
  const detail = clampDetail(loc.detail, fileDetail);
  /** Hand arrangement is applied and saved only on the file's own level. */
  const atFileLevel = detail === fileDetail;
  const flowKey = `${state.file}|${mode}|${detail}`;

  const page = useMemo<Page | null>(() => (doc ? buildPage(doc, mode, { detail }) : null), [doc, mode, detail]);
  /** The layout file with its keys made view keys of this diagram (correct at the file's level). */
  const normalized = useMemo<LayoutFile | null>(() => (doc && state.layout ? normalizeLayout(state.layout, doc) : null), [doc, state.layout]);
  // Read by the layout effect, which reruns on a new page or a reset, not on every save.
  const normalizedRef = useRef(normalized);
  normalizedRef.current = normalized;

  useEffect(() => {
    if (!page || !doc) return;
    let cancelled = false;
    const file = state.file;
    const saved = page.detail === detailOf(doc) ? normalizedRef.current : null;
    const hand = { ...(saved?.frames ?? {}) };
    const rebuild = (v: { path: ViewPath }, labelEdges: ReadonlySet<string>) => buildView(doc, v.path, page.mode, { labelEdges, detail: page.detail });
    void layoutPage(page, rebuild, saved, cacheRef.current!).then((laid) => {
      if (cancelled) return;
      const positions = placeFrames(frameBoxes(page, laid), hand);
      setFlow(toCanvasFlow(toPageFlow(page, laid, positions, file, ++stamp.current), laid, doc, hand));
    });
    return () => {
      cancelled = true;
    };
  }, [page, arranged]);

  /** The center of the canvas on screen, in flow coordinates. */
  const readCenter = useCallback((): Point | null => {
    const el = canvasRef.current;
    if (!el) return null;
    const vp = getViewport();
    return { x: (el.clientWidth / 2 - vp.x) / vp.zoom, y: (el.clientHeight / 2 - vp.y) / vp.zoom };
  }, [getViewport]);

  const fitViewKey = useCallback(
    (key: string, inline?: string) => {
      setTarget({ type: 'view', key });
      void fitView({ nodes: [{ id: inline ? canvasId(key, inline) : frameId(key) }], ...VIEW_FIT });
    },
    [fitView, setTarget],
  );
  const fitPage = useCallback(() => {
    setTarget({ type: 'page' });
    void fitView(PAGE_FIT);
  }, [fitView, setTarget]);
  const fitAt = useCallback((at: { view: string; inline?: string }) => fitViewKey(at.view, at.inline), [fitViewKey]);

  const frames = flow?.frames;
  const currentView = useMemo<string | null>(() => {
    if (!frames) return null;
    if (target?.type === 'view' && frames.has(target.key)) return target.key;
    return center ? frameUnder(frames, center) : null;
  }, [frames, target, center]);
  const currentRef = useRef(currentView);
  currentRef.current = currentView;
  // A new page (dial, Before/After) is rendered before the camera is set up for it: until then the
  // view to keep is the one of the page before.
  if (flow && lastFit.current === flow.key) lastView.current = currentView;
  const currentPv = page?.views.find((v) => v.key === currentView);

  /** Where Esc and ↑ Parent go from view `key`: where its instance was entered, else its back view. */
  const backOf = useCallback(
    (key: string): string | null => {
      const back = cameFrom.current.get(key) ?? page?.views.find((v) => v.key === key)?.back ?? null;
      return back !== null && flowRef.current?.frames.has(back) ? back : null;
    },
    [page],
  );

  /**
   * Fits the camera on some nodes (both ends of a wire): no readable-zoom limit, no target. When the
   * side panel is still sliding in (the first click of a double-click opened it), the fit waits.
   */
  const fitNodes = useCallback(
    (ids: string[]) => {
      setTarget(null);
      const fit = (): void => {
        pendingPan.current = null;
        void fitView({ nodes: ids.map((id) => ({ id })), padding: 0.3, duration: 250, maxZoom: VIEW_FIT.maxZoom, minZoom: PAGE_FIT.minZoom });
      };
      const sliding = PANEL_SLIDE_MS - (Date.now() - panelOpenedAt.current);
      if (sliding > 0) pendingPan.current = setTimeout(fit, sliding);
      else fit();
    },
    [fitView, setTarget],
  );

  /** The part of a node that must be on screen: a frame's name, or the whole block. */
  const visibleBounds = useCallback(
    (id: string): Box | null => {
      const n = getInternalNode(id);
      if (!n) return null;
      const { x, y } = n.internals.positionAbsolute;
      const width = n.measured.width ?? n.width ?? 0;
      const height = n.measured.height ?? n.height ?? 0;
      if (n.type === 'view') return { x, y: y - NAME_STRIP, width: Math.min(width, NAME_WIDTH), height: NAME_STRIP };
      if (n.type === 'frame') return { x, y, width: Math.min(width, NAME_WIDTH), height: NAME_STRIP };
      return { x, y, width, height };
    },
    [getInternalNode],
  );

  /**
   * Pans just enough to show nodes that are partly off screen; the zoom never changes (spec §5.3).
   * When the click also opens the side panel, the canvas narrows first, so the pan waits for it.
   */
  const showOnScreen = useCallback(
    (ids: string[], opensPanel = false) => {
      const run = (): void => {
        const el = canvasRef.current;
        const boxes = ids.map(visibleBounds).filter((b): b is Box => b !== null);
        if (!el || !boxes.length) return;
        const bounds = boxes.length === 1 ? boxes[0]! : getNodesBounds(ids);
        const next = panToShow(getViewport(), { width: el.clientWidth, height: el.clientHeight }, bounds);
        if (!next) return;
        setTarget(null);
        void setViewport(next, { duration: 250 });
      };
      if (pendingPan.current !== null) clearTimeout(pendingPan.current);
      pendingPan.current = null;
      if (opensPanel && !panelOpenRef.current) {
        pendingPan.current = setTimeout(() => {
          pendingPan.current = null;
          run();
        }, PANEL_SLIDE_MS);
      } else run();
    },
    [visibleBounds, getNodesBounds, getViewport, setViewport, setTarget],
  );

  /** Selects one node on the canvas (and nothing else). */
  const selectOnly = useCallback((id: string) => {
    setFlow((f) => f && { ...f, nodes: f.nodes.map((n) => (!!n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })) });
  }, []);

  const openNodePanel = useCallback((n: LogicFlowNode) => {
    const v = n.data.view;
    setPanelId(n.id);
    setPanel(v.unexplored ? { type: 'unexplored', node: v } : { type: 'node', node: v });
  }, []);

  /** Opens the panel of node `id` of `scope` where the page shows it, and fits its view. */
  const showRef = useCallback(
    (scope: string, id: string, f: CanvasFlow | null = flowRef.current) => {
      if (!doc || !f) return false;
      const found = findOnPage(f.page, doc, scope, id);
      if (!found) return false;
      fitViewKey(found.view);
      const node = f.nodes.find((n) => n.id === canvasId(found.view, found.node));
      if (node && !isViewNode(node) && node.data.view.ref?.id === id) openNodePanel(node);
      return true;
    },
    [doc, fitViewKey, openNodePanel],
  );

  // Re-measure handles after every layout. The camera is fitted only when a diagram opens, the
  // dial or Before/After changes, or on an explicit action; a reload or a drag never moves it.
  useEffect(() => {
    const f = flowRef.current;
    if (!f) return;
    for (const n of f.nodes) updateNodeInternals(n.id);
    if (f.key !== flowKey || lastFit.current === f.key || !doc) return;
    lastFit.current = f.key;
    const request = openRequest.current;
    openRequest.current = null;
    const previous = targetRef.current;
    const kept = lastView.current;
    requestAnimationFrame(() => {
      const fitDefault = (): void => {
        const focus = initialPath(doc);
        if (focus.length) fitAt(viewForPath(f.page, doc, focus));
        else if (f.page.views.length === 1) fitViewKey(f.page.views[0]!.key);
        else fitPage();
      };
      if (!request) {
        // The dial or Before/After changed: the same view when it still exists, else the page.
        if (previous?.type !== 'page' && kept !== null && f.frames.has(kept)) fitViewKey(kept);
        else fitPage();
      } else if (request.type === 'page') fitPage();
      else if (request.type === 'path') fitAt(viewForPath(f.page, doc, request.path));
      else if (request.type === 'node') {
        if (!showRef('', request.id, f)) fitDefault();
      } else fitDefault();
    });
  }, [flow?.stamp, flowKey, doc, fitAt, fitViewKey, fitPage, showRef, updateNodeInternals]);

  // The address names the current view, or nothing while the whole page is fitted.
  useEffect(() => {
    if (startedFor.current === null || !flow || flow.key !== flowKey || lastFit.current !== flow.key) return;
    if (target?.type === 'page') writeHash(null, loc.mode, loc.file, loc.detail);
    else if (currentPv) writeHash(currentPv.path, loc.mode, loc.file, loc.detail);
  }, [flow, flowKey, target, currentPv, loc.mode, loc.file, loc.detail]);

  /** Follows a `see` link: "file.logic.json" or "file.logic.json#node". */
  const openLink = useCallback(
    (see: string) => {
      const [name = '', node] = see.split('#');
      setPanel(null);
      setHighlight(new Set());
      setActiveRisk(null);
      setTip(null);
      if (name === state.file) {
        if (node) showRef('', node);
        return;
      }
      pendingLink.current = node ?? null;
      setLoc({ path: null, mode: 'after', file: name === openedFile ? undefined : name, explicit: true });
    },
    [state.file, openedFile, setLoc, showRef],
  );

  // Dragging: blocks snap level with a wire's other end, and frames grow to keep their children.
  // A view frame is dragged by its name and carries its contents.
  // Selecting: click, Shift/Cmd-click to add, Shift-drag a box, Cmd/Ctrl+A for the current view.
  const onNodesChange = useCallback((changes: NodeChange<PageFlowNode>[]) => {
    const moves = changes.flatMap((c) => (c.type === 'position' && c.position ? [{ id: c.id, ...c.position }] : []));
    const picks = new Map(changes.flatMap((c) => (c.type === 'select' ? [[c.id, c.selected] as const] : [])));
    if (!moves.length && !picks.size) return;
    setFlow((f) => {
      if (!f) return f;
      const nodes = picks.size ? f.nodes.map((n) => (picks.has(n.id) && picks.get(n.id) !== !!n.selected ? { ...n, selected: picks.get(n.id) } : n)) : f.nodes;
      return moves.length ? moveNodes({ ...f, nodes }, moves) : { ...f, nodes };
    });
  }, []);

  const selectAll = useCallback((selected: boolean) => {
    const key = currentRef.current;
    const inView = (n: PageFlowNode): boolean =>
      !selected || key === null || (isViewNode(n) ? n.data.pageView.key === key : n.data.viewKey === key);
    setFlow((f) => f && { ...f, nodes: f.nodes.map((n) => (!!n.selected === (selected && inView(n)) ? n : { ...n, selected: selected && inView(n) })) });
  }, []);

  const { saveLayout } = state;
  /** Saves part of the layout file, keeping everything else in it. */
  const saveParts = useCallback(
    (levels: LayoutFile['levels'], frames: LayoutFile['frames']) => {
      const base = normalizedRef.current;
      saveLayout({ version: LAYOUT_VERSION, levels: { ...(base?.levels ?? {}), ...levels }, frames: { ...(base?.frames ?? {}), ...frames } });
    },
    [saveLayout],
  );

  // Dropping blocks: frames hug their children again and the view's positions are saved.
  // Dropping a frame: it moves clear of the others and its place is saved.
  const onDrop = useCallback(
    (dragged: PageFlowNode[]) => {
      const f = flowRef.current;
      if (!f || !dragged.length) return;
      const framesDropped = dragged.filter(isViewNode).map((n) => n.data.pageView.key);
      const viewsDropped = [...new Set(dragged.filter((n) => !isViewNode(n)).map((n) => (n as LogicFlowNode).data.viewKey))];
      const result = framesDropped.length ? dropFrames(f, framesDropped) : dropBlocks(f, viewsDropped);
      setFlow(result.flow);
      // Below the file's level the blocks differ: the arrangement lasts until a reload.
      if (atFileLevel && (Object.keys(result.levels).length || Object.keys(result.frames).length)) saveParts(result.levels, result.frames);
    },
    [atFileLevel, saveParts],
  );
  const onNodeDragStop = useCallback((_e: unknown, _n: PageFlowNode, dragged: PageFlowNode[]) => onDrop(dragged), [onDrop]);
  const onSelectionDragStop = useCallback((_e: unknown, dragged: PageFlowNode[]) => onDrop(dragged), [onDrop]);

  // Auto layout (spec §5.8): with the page fitted it resets the frames, else the current view.
  const autoLayout: 'frames' | 'view' | null =
    !doc || !atFileLevel || !normalized
      ? null
      : target?.type === 'page' && Object.keys(normalized.frames).length
        ? 'frames'
        : currentView !== null && normalized.levels[currentView]
          ? 'view'
          : null;
  const resetLayout = useCallback(() => {
    const base = normalizedRef.current;
    if (!base || !autoLayout) return;
    const levels = { ...base.levels };
    if (autoLayout === 'view' && currentView !== null) delete levels[currentView];
    saveLayout({ version: LAYOUT_VERSION, levels, frames: autoLayout === 'frames' ? {} : base.frames });
    setArranged((n) => n + 1);
  }, [autoLayout, currentView, saveLayout]);

  /** A level at or below the file's: show it, and start clean (no panel, selection or highlight). */
  const changeDetail = useCallback(
    (d: Detail) => {
      selectAll(false);
      setPanel(null);
      setHighlight(new Set());
      setActiveRisk(null);
      setTip(null);
      setLoc((l) => ({ ...l, detail: d }));
    },
    [selectAll, setLoc],
  );

  /** Shows the view that holds `path` (its own view, or the inline frame drawing it). */
  const navigate = useCallback(
    (path: ViewPath) => {
      setTip(null);
      if (page && doc) fitAt(viewForPath(page, doc, path));
    },
    [page, doc, fitAt],
  );

  /** ↑ Parent: the view Esc goes back to from the current one (none while the page is fitted). */
  const parentKey = target?.type === 'page' || currentView === null ? null : backOf(currentView);
  const parentPv = parentKey === null ? undefined : page?.views.find((v) => v.key === parentKey);
  /** One step out: the current view's parent view, else the whole page. */
  const goUp = useCallback(() => {
    const key = currentRef.current;
    const back = key === null ? null : backOf(key);
    if (back !== null) fitViewKey(back);
    else fitPage();
  }, [backOf, fitViewKey, fitPage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll(true);
        return;
      }
      // Shift+1 fits the whole page, Shift+2 the current view (by key position, any layout).
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
        e.preventDefault();
        const key = currentRef.current;
        if (e.code === 'Digit1') fitPage();
        else if (key !== null) fitViewKey(key);
        return;
      }
      if (e.key !== 'Escape') return;
      // An open popover (the dial's request, the legend) takes Esc for itself.
      if (document.querySelector('.lb-popover')) return;
      // React Flow would select a focused block on Esc; here Esc only steps back.
      if (e.target instanceof Element && e.target.closest('.react-flow__node')) e.stopPropagation();
      // Esc steps back one thing at a time: the selection, the panel, the parent view, the page.
      if (flowRef.current?.nodes.some((n) => n.selected)) selectAll(false);
      else if (panel && panel.type !== 'risks') setPanel(null);
      else if (targetRef.current?.type !== 'page') goUp();
    };
    // Capture: runs before React Flow's own key handling on a focused block.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [panel, goUp, selectAll, fitPage, fitViewKey]);

  /** Double-click: a closed box or reusable block fits its view, an inline group its frame. */
  const enter = useCallback(
    (n: LogicFlowNode) => {
      const v = n.data.view;
      if (!page || !doc) return;
      if (v.unexplored) {
        openNodePanel(n);
        return;
      }
      if (!v.enterable && v.see) {
        openLink(v.see);
        return;
      }
      const pv = page.views.find((p) => p.key === n.data.viewKey);
      if (!v.enterable || !v.ref || !pv) return;
      // The last path element is a group root (same scope) or an instance (whose body we are in).
      const base = pv.view.rootGroup !== undefined ? pv.view.path.slice(0, -1) : pv.view.path;
      const at = viewForPath(page, doc, [...base, v.ref.id]);
      // A reusable block's view is shared by its instances: Esc goes back to this one.
      if (v.kind === 'instance' && at.view.startsWith('type:')) cameFrom.current.set(at.view, n.data.viewKey);
      selectAll(false);
      setPanel(null);
      setHighlight(new Set());
      setTip(null);
      fitAt(at);
    },
    [page, doc, fitAt, openLink, openNodePanel, selectAll],
  );

  /** The other end of a boundary pin's wire, in its own frame: both ends fitted, that end highlighted. */
  const showOtherEnd = useCallback(
    (pin: LogicFlowNode) => {
      const f = flowRef.current;
      const v = pin.data.view;
      // A block type's own ports (ref set) have no other end to go to.
      if (!doc || !f || v.ref || !v.outsideRef) return;
      const scope = f.page.views.find((p) => p.key === pin.data.viewKey)?.view.scope ?? '';
      const found = findOnPage(f.page, doc, scope, v.outsideRef.split('.')[0]!);
      if (!found) return;
      const other = canvasId(found.view, found.node);
      setActiveRisk(null);
      setHighlight(new Set([nodeKey(other)]));
      fitNodes([pin.id, other]);
    },
    [doc, fitNodes],
  );

  // A click selects and never zooms; it pans only to show what is partly off screen (spec §5.3).
  const onNodeClick: NodeMouseHandler<PageFlowNode> = useCallback(
    (_e, n) => {
      setTip(null);
      if (isViewNode(n)) {
        // A frame name: the frame is selected (React Flow did it); no block panel stays open.
        setPanel((p) => (p?.type === 'risks' ? p : null));
        showOnScreen([n.id]);
        return;
      }
      const v = n.data.view;
      if (v.connector) {
        // A flag points at the other end of its wire: highlight it, and pan if it is off screen.
        setPanel(null);
        setActiveRisk(null);
        const peers = v.connector.peers.map((id) => canvasId(n.data.viewKey, id));
        setHighlight(new Set(peers.map(nodeKey)));
        showOnScreen(peers);
        return;
      }
      openNodePanel(n);
      showOnScreen([n.id], true);
    },
    [openNodePanel, showOnScreen],
  );

  // A double-click fits: a view, an inline frame, both ends of a wire, or enters a block.
  const onNodeDoubleClick: NodeMouseHandler<PageFlowNode> = useCallback(
    (_e, n) => {
      setTip(null);
      if (isViewNode(n)) {
        selectAll(false);
        fitViewKey(n.data.pageView.key);
        return;
      }
      const v = n.data.view;
      if (v.connector) fitNodes([n.id, ...v.connector.peers.map((id) => canvasId(n.data.viewKey, id))]);
      else if (v.type === 'pin' && !v.ref) showOtherEnd(n);
      else if (v.type === 'frame') {
        selectAll(false);
        setPanel(null);
        fitViewKey(n.data.viewKey, v.id);
      } else enter(n);
    },
    [enter, fitNodes, fitViewKey, selectAll, showOtherEnd],
  );

  /** "Show the other end" in a boundary pin's panel. */
  const onShowEnd = useCallback(
    (pin: ViewNode) => {
      const nodes = flowRef.current?.nodes ?? [];
      const isPin = (n: PageFlowNode): n is LogicFlowNode => !isViewNode(n) && n.data.view.id === pin.id;
      const node = nodes.find((n) => n.id === panelId && isPin(n)) ?? nodes.find((n) => isPin(n) && n.data.viewKey === currentRef.current) ?? nodes.find(isPin);
      if (node && !isViewNode(node)) showOtherEnd(node);
    },
    [panelId, showOtherEnd],
  );

  const onEdgeEnter: EdgeMouseHandler<PageFlowEdge> = useCallback((e, edge) => {
    if (isTyped(edge)) setTip({ edge: edge.data.view, x: e.clientX, y: e.clientY });
  }, []);
  // A click selects the wire and opens its panel; a connector stub stands for its wire.
  const onEdgeClick: EdgeMouseHandler<PageFlowEdge> = useCallback(
    (_e, edge) => {
      setTip(null);
      if (!isTyped(edge)) return;
      const scope = page?.views.find((v) => v.key === edge.data.viewKey)?.view.scope ?? '';
      setPanel({ type: 'wire', edge: edge.data.view, scope });
    },
    [page],
  );
  const onEdgeMove: EdgeMouseHandler<PageFlowEdge> = useCallback((e, edge) => {
    if (isTyped(edge)) setTip({ edge: edge.data.view, x: e.clientX, y: e.clientY });
  }, []);
  const onEdgeLeave = useCallback(() => setTip(null), []);

  const onRisk = useCallback(
    (risk: Risk) => {
      if (!doc) return;
      const t = riskTarget(doc, risk);
      setActiveRisk(risk.id);
      setHighlight(t.highlight);
      navigate(t.path);
    },
    [doc, navigate],
  );

  const onPaneClick = useCallback(() => {
    if (panel?.type !== 'risks') {
      setPanel(null);
      setHighlight(new Set());
      setActiveRisk(null);
    }
  }, [panel]);

  // The camera: a move the reader makes (with a mouse or touch event) drops the fitted target.
  const onMoveStart = useCallback((event: MouseEvent | TouchEvent | null) => {
    if (event) setTarget(null);
  }, [setTarget]);
  const onMoveEnd = useCallback(() => setCenter(readCenter()), [readCenter]);
  useEffect(() => {
    if (flow) setCenter(readCenter());
  }, [flow?.stamp, readCenter]);

  const [navOpen, setNavOpen] = useState(true);

  /** The Layers tree, from the same page as the frames on the canvas. */
  const rows = useMemo<LayerRow[]>(() => (flow ? buildLayers(flow.page) : []), [flow?.page]);

  /**
   * Centers the camera on a node at the current zoom (zoom 1 from the Map stage). When the side
   * panel is still sliding in (the first click of a double-click opened it), the move waits.
   */
  const centerOn = useCallback(
    (id: string) => {
      const n = getInternalNode(id);
      if (!n) return;
      const { x, y } = n.internals.positionAbsolute;
      const cx = x + (n.measured.width ?? n.width ?? 0) / 2;
      const cy = y + (n.measured.height ?? n.height ?? 0) / 2;
      setTarget(null);
      const run = (): void => {
        pendingPan.current = null;
        void centerCamera(cx, cy, { zoom: zoomStage === 'map' ? 1 : getViewport().zoom, duration: 250 });
      };
      const sliding = PANEL_SLIDE_MS - (Date.now() - panelOpenedAt.current);
      if (sliding > 0) pendingPan.current = setTimeout(run, sliding);
      else run();
    },
    [getInternalNode, centerCamera, getViewport, zoomStage, setTarget],
  );

  // A click on a Layers row selects (a block opens its panel) and pans only if what it names is
  // off screen; the zoom never changes (spec §5.3, §5.5).
  const onRowClick = useCallback(
    (row: LayerRow) => {
      setHighlight(new Set());
      setActiveRisk(null);
      setTip(null);
      const f = flowRef.current;
      if (!f) return;
      if (row.kind === 'view') {
        const id = frameId(row.viewKey);
        setPanel((p) => (p?.type === 'risks' ? p : null));
        selectOnly(id);
        showOnScreen([id]);
        return;
      }
      const node = f.nodes.find((n) => n.id === canvasId(row.viewKey, row.node!));
      if (!node || isViewNode(node)) return;
      selectOnly(node.id);
      openNodePanel(node);
      showOnScreen([node.id], true);
    },
    [openNodePanel, selectOnly, showOnScreen],
  );

  // A double-click fits a view (or an inline group's frame) and centers on a block.
  const onRowDoubleClick = useCallback(
    (row: LayerRow) => {
      setTip(null);
      if (row.kind === 'view') {
        selectAll(false);
        fitViewKey(row.viewKey);
        return;
      }
      const node = flowRef.current?.nodes.find((n) => n.id === canvasId(row.viewKey, row.node!));
      if (!node || isViewNode(node)) return;
      if (node.data.view.type === 'frame') {
        selectAll(false);
        setPanel((p) => (p?.type === 'risks' ? p : null));
        fitViewKey(row.viewKey, row.node);
      } else centerOn(node.id);
    },
    [selectAll, fitViewKey, centerOn],
  );

  /** Shows a block from the side panel: fits its view and selects it. */
  const selectNode = useCallback((scope: string, id: string) => void showRef(scope, id), [showRef]);

  const panelNode = panel && (panel.type === 'node' || panel.type === 'unexplored') ? panel.node : null;
  const selectedId = panelNode ? panelId : null;
  /** The row to mark in Layers: the one block or frame selected, else the block whose panel is open. */
  const selectedRow = useMemo(() => {
    const picked = (flow?.nodes ?? []).filter((n) => n.selected);
    return picked.length === 1 ? picked[0]!.id : picked.length ? null : selectedId;
  }, [flow?.nodes, selectedId]);
  const selectedWire = panel?.type === 'wire' ? refKey(panel.scope, panel.edge.wireIds[0]!) : null;
  const hoveredEdge = tip ? tip.edge.id : null;

  const nodes = useMemo<PageFlowNode[]>(
    () =>
      (flow?.nodes ?? []).map((n) => {
        if (isViewNode(n)) {
          const current = n.data.pageView.key === currentView;
          return current === n.data.current ? n : { ...n, data: { ...n.data, current } };
        }
        const ref = n.data.view.ref;
        const highlighted = highlight.has(nodeKey(n.id)) || (!!ref && highlight.has(refKey(ref.scope, ref.id)));
        return { ...n, data: { ...n.data, showChanges, selected: n.id === selectedId, highlighted } };
      }),
    [flow?.nodes, showChanges, selectedId, highlight, currentView],
  );
  /** Each view's scope ('' or a block type), for the ref keys of its wires. */
  const scopes = useMemo(() => new Map((page?.views ?? []).map((v) => [v.key, v.view.scope])), [page]);
  const edges = useMemo<PageFlowEdge[]>(
    () =>
      (flow?.edges ?? []).map((e) => {
        if (!isTyped(e)) return e;
        const d = e.data;
        const off = d.viewKey !== undefined ? flow?.offsets.get(d.viewKey) : undefined;
        const scope = (d.viewKey !== undefined ? scopes.get(d.viewKey) : undefined) ?? '';
        return {
          ...e,
          data: {
            ...d,
            route: off && d.route ? d.route.map((p) => ({ x: p.x + off.x, y: p.y + off.y })) : d.route,
            showChanges,
            hovered: e.id === hoveredEdge,
            highlighted: d.view.wireIds.some((w) => highlight.has(refKey(scope, w)) || refKey(scope, w) === selectedWire),
          },
        };
      }),
    [flow?.edges, flow?.offsets, showChanges, hoveredEdge, highlight, selectedWire, scopes],
  );

  const { edit: applyDocEdit, save: saveDraft, discard } = state;
  const edit = useCallback(
    (e: Edit): string | null => {
      setSaved(null);
      setSaveError(null);
      return applyDocEdit(e);
    },
    [applyDocEdit],
  );
  const onSave = useCallback(async () => {
    setSaving(true);
    const result = await saveDraft();
    setSaving(false);
    if (result.ok) setSaved({ summary: result.summary, review: result.review });
    else setSaveError(result.message);
  }, [saveDraft]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(null), 20_000);
    return () => clearTimeout(timer);
  }, [saved]);

  // The panel follows the block or wire through edits; one an edit deleted closes it.
  useEffect(() => {
    if (!doc || !panel) return;
    if ((panel.type === 'node' || panel.type === 'unexplored') && panel.node.ref && !findNode(doc, panel.node.ref.scope, panel.node.ref.id)) setPanel(null);
    if (panel.type === 'wire') {
      const wires = panel.scope ? doc.blockTypes?.[panel.scope]?.body?.wires : doc.wires;
      if (!wires?.some((w) => w.id === panel.edge.wireIds[0])) setPanel(null);
    }
  }, [doc, panel]);
  // Several blocks selected: the panel offers one reference for all of them.
  const selectedRefs = useMemo(
    () => (flow?.nodes ?? []).flatMap((n) => (n.selected && !isViewNode(n) && n.data.view.ref && !n.data.view.connector ? [n.data.view.ref] : [])),
    [flow?.nodes],
  );
  const shownPanel = useMemo<Panel>(() => {
    if (selectedRefs.length > 1) return { type: 'selection', refs: selectedRefs };
    if (!panel || (panel.type !== 'node' && panel.type !== 'unexplored')) return panel;
    const live = flow?.nodes.find((n) => n.id === panelId);
    const v = live && !isViewNode(live) ? live.data.view : undefined;
    return v && v !== panel.node && v.ref?.id === panel.node.ref?.id ? { ...panel, node: v } : panel;
  }, [panel, panelId, flow?.nodes, selectedRefs]);
  if (shownPanel !== null && !panelOpenRef.current) panelOpenedAt.current = Date.now();
  panelOpenRef.current = shownPanel !== null;

  const openRisks = (doc?.risks ?? []).filter((r) => r.status === 'open').length;
  const errors = state.issues.filter((i) => i.level === 'error');

  return (
    <div className="lb-app">
      {doc && navOpen && (
        <LeftBar
          doc={doc}
          rows={rows}
          currentView={target?.type === 'page' ? null : currentView}
          selected={selectedRow}
          showChanges={showChanges}
          files={state.files}
          currentFile={state.file}
          onOpenFile={openLink}
          onRowClick={onRowClick}
          onRowDoubleClick={onRowDoubleClick}
        />
      )}
      <div className="lb-main">
      <header className="lb-bar">
        {doc && (
          <button className="lb-icon-button" onClick={() => setNavOpen((o) => !o)} aria-label={navOpen ? 'Hide layers' : 'Show layers'} title={navOpen ? 'Hide layers' : 'Show layers'}>
            ☰
          </button>
        )}
        <div className="lb-level">
          {parentPv && (
            <button className="lb-up" onClick={goUp} title={`Fit the parent view: ${parentPv.label} (Esc)`}>
              ↑ {parentPv.label}
            </button>
          )}
          <strong>{doc ? (target?.type === 'page' ? doc.subject.title : (currentPv?.label ?? doc.subject.title)) : 'agentic-fbd'}</strong>
        </div>
        <div className="lb-spacer" />
        {!state.connected && state.loaded && <span className="lb-chip lb-chip-offline">offline</span>}
        {!state.layoutSaved && (
          <span className="lb-chip lb-chip-offline" title="The arrangement is kept until you reload">
            layout not saved
          </span>
        )}
        {autoLayout && (
          <button
            className="lb-pill"
            onClick={resetLayout}
            title={
              autoLayout === 'frames'
                ? `Place every frame automatically again (drops the frame places from ${layoutFileName(state.file)})`
                : `Lay this view out automatically again (drops its positions from ${layoutFileName(state.file)})`
            }
          >
            Auto layout
          </button>
        )}
        {doc && <DetailDial fileDetail={fileDetail} value={detail} filePath={state.path} onChange={changeDetail} />}
        {design && (
          <div className="lb-segmented" role="group" aria-label="View">
            {(['before', 'after'] as const).map((m) => (
              <button key={m} className={mode === m ? 'lb-on' : ''} onClick={() => setLoc((l) => ({ ...l, mode: m }))}>
                {m === 'before' ? 'Before' : 'After'}
              </button>
            ))}
          </div>
        )}
        {(doc?.risks?.length ?? 0) > 0 && (
          <button className={`lb-pill${panel?.type === 'risks' ? ' lb-on' : ''}`} onClick={() => setPanel(panel?.type === 'risks' ? null : { type: 'risks' })}>
            Risks <b className={openRisks ? 'lb-count-open' : ''}>{openRisks}</b>
          </button>
        )}
        {doc && (
          <button className="lb-icon-button" onClick={fitPage} aria-label="Fit page" title="Fit page (Shift+1)">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="lb-fit-icon">
              <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
            </svg>
          </button>
        )}
        {doc && <HelpButton design={design} />}
      </header>

      {!state.valid && errors.length > 0 && (
        <div className="lb-banner" role="alert">
          <b>
            {errors.length} validation {errors.length === 1 ? 'error' : 'errors'} in {state.path || 'the file'}
            {doc ? ' — showing the last valid version' : ''}
          </b>
          <ul>
            {errors.slice(0, 8).map((e, i) => (
              <li key={i}>{e.message}</li>
            ))}
            {errors.length > 8 && <li>…and {errors.length - 8} more</li>}
          </ul>
        </div>
      )}

      <div className="lb-stage">
        <div className={zoomStage === 'map' ? 'lb-canvas lb-map' : 'lb-canvas'} ref={canvasRef}>
          {doc ? (
            <ReactFlow<PageFlowNode, PageFlowEdge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodesConnectable={false}
              // A small wobble while clicking is still a click, not a drag.
              nodeDragThreshold={4}
              nodeClickDistance={4}
              onNodesChange={onNodesChange}
              onNodeDragStop={onNodeDragStop}
              onSelectionDragStop={onSelectionDragStop}
              multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
              // Nothing in the diagram is deleted from the canvas.
              deleteKeyCode={null}
              zoomOnDoubleClick={false}
              minZoom={0.02}
              maxZoom={2.5}
              onMoveStart={onMoveStart}
              onMoveEnd={onMoveEnd}
              onNodeClick={onNodeClick}
              onNodeDoubleClick={onNodeDoubleClick}
              // An edge click handler also keeps React Flow from marking edges "inactive"
              // (pointer-events: none) when they are not selectable.
              onEdgeClick={onEdgeClick}
              onEdgeMouseEnter={onEdgeEnter}
              onEdgeMouseMove={onEdgeMove}
              onEdgeMouseLeave={onEdgeLeave}
              onPaneClick={onPaneClick}
            >
              <Background gap={18} size={1.2} />
              {/* The fit button does what Fit page does: it also makes the whole page the camera target. */}
              <Controls showInteractive={false} fitViewOptions={PAGE_FIT} onFitView={fitPage} />
            </ReactFlow>
          ) : (
            <div className="lb-empty">{state.loaded ? 'No diagram to show yet.' : 'Loading…'}</div>
          )}
          {doc && (
            <EditBar
              draft={state.draft}
              doc={doc}
              issues={state.issues}
              saved={saved}
              saving={saving}
              error={saveError}
              draftSaved={state.draftSaved}
              onSave={() => void onSave()}
              onDiscard={() => {
                setSaveError(null);
                discard();
              }}
            />
          )}
        </div>
        {doc && (
          <SidePanel
            panel={shownPanel}
            doc={doc}
            filePath={state.path}
            mode={mode}
            detail={detail}
            showChanges={showChanges}
            onClose={() => {
              selectAll(false);
              setPanel(null);
              setHighlight(new Set());
              setActiveRisk(null);
            }}
            onNavigate={navigate}
            onOpenLink={openLink}
            onRisk={onRisk}
            activeRisk={activeRisk}
            onSelect={selectNode}
            onShowEnd={onShowEnd}
            edit={edit}
            original={state.draft?.original ?? null}
          />
        )}
      </div>
      </div>
      {tip && doc && <EdgeTooltip tip={tip} doc={doc} detail={detail} />}
    </div>
  );
}

// ---- The page on the canvas -----------------------------------------------------------------

/** How far above a frame its name reaches, and how much of the name a pan keeps on screen. */
const NAME_STRIP = 28;
const NAME_WIDTH = 320;
/** The side panel's slide-in (styles.css `.lb-panel` transition), plus a frame. */
const PANEL_SLIDE_MS = 200;

/** A highlight entry for one canvas node (a peer flag, a pin's other end); risks use ref keys. */
function nodeKey(canvas: string): string {
  return `node:${canvas}`;
}

function isViewNode(n: PageFlowNode): n is ViewFlowNode {
  return n.type === 'view';
}

function isTyped(e: PageFlowEdge): e is LogicFlowEdge & { data: NonNullable<LogicFlowEdge['data']> } {
  return e.type === 'typed' && !!e.data;
}

/** What placeFrames needs to know of each laid-out view. */
function frameBoxes(page: Page, laid: LaidView[]) {
  const byKey = new Map(page.views.map((v) => [v.key, v]));
  return laid.map((l) => ({ key: l.key, parent: byKey.get(l.key)?.parent ?? null, kind: byKey.get(l.key)!.kind, width: l.width, height: l.height }));
}

/** The page flow with the top frame's header, each wire's view, and what dragging needs. */
function toCanvasFlow(f: PageFlow, laid: LaidView[], doc: LogicDoc, hand: Record<string, SavedPosition>): CanvasFlow {
  const edgeView = new Map<string, string>();
  for (const l of laid) for (const e of l.view.edges) edgeView.set(canvasId(l.key, e.id), l.key);
  const nodes = f.nodes.map((n): PageFlowNode => {
    if (!isViewNode(n)) return n;
    // The frame lets clicks and pans through; its name is the handle to drag it by.
    const style = { ...n.style, pointerEvents: 'none' as const };
    return n.data.pageView.kind === 'top' ? { ...n, style, data: { ...n.data, intent: doc.subject.intent, scope: doc.subject.scope } } : { ...n, style };
  });
  const edges = f.edges.map((e): PageFlowEdge => (isTyped(e) ? { ...e, data: { ...e.data, viewKey: edgeView.get(e.id) } } : e));
  return { ...f, nodes, edges, views: new Map(laid.map((l) => [l.key, l.view])), offsets: new Map(), hand };
}

/** The room a view leaves above its content (the top-level view's header). */
function topPadding(f: CanvasFlow, key: string): number {
  return VIEW_PADDING.top + (f.page.views.find((v) => v.key === key)?.kind === 'top' ? TOP_HEADER_HEIGHT : 0);
}

/** The view node id of a canvas id in view `key`. */
function plainId(key: string, id: string): string {
  return key ? id.slice(key.length + 1) : id;
}

/** The boxes of one view's nodes, keyed by view node id, relative to their parents. */
function viewBoxes(nodes: readonly PageFlowNode[], key: string): Map<string, Box> {
  const out = new Map<string, Box>();
  for (const n of nodes) {
    if (isViewNode(n) || n.data.viewKey !== key) continue;
    out.set(plainId(key, n.id), { x: n.position.x, y: n.position.y, width: n.width ?? 0, height: n.height ?? 0 });
  }
  return out;
}

/** Writes positions and sizes back into the React Flow nodes, keyed by canvas id. */
function withBoxes(nodes: readonly PageFlowNode[], boxes: ReadonlyMap<string, Box>): PageFlowNode[] {
  return nodes.map((n) => {
    const b = boxes.get(n.id);
    if (!b) return n;
    const moved = b.x !== n.position.x || b.y !== n.position.y;
    const resized = b.width !== n.width || b.height !== n.height;
    if (!moved && !resized) return n;
    return {
      ...n,
      position: moved ? { x: b.x, y: b.y } : n.position,
      ...(resized ? { width: b.width, height: b.height, style: { ...n.style, width: b.width, height: b.height } } : {}),
    } as PageFlowNode;
  });
}

/** Each frame's box on the page, from its node. */
function framesOf(nodes: readonly PageFlowNode[]): Map<string, Box> {
  const out = new Map<string, Box>();
  for (const n of nodes) if (isViewNode(n)) out.set(n.data.pageView.key, { x: n.position.x, y: n.position.y, width: n.width ?? 0, height: n.height ?? 0 });
  return out;
}

/** Frame boxes with canvas ids, for withBoxes. */
function frameEntry(key: string, box: Box): [string, Box] {
  return [frameId(key), box];
}

/** The flow with new frame boxes, the frames map and the offsets of the views whose frame moved. */
function withFrames(f: CanvasFlow, nodes: PageFlowNode[], next: ReadonlyMap<string, Box>): CanvasFlow {
  const before = framesOf(nodes);
  const offsets = new Map(f.offsets);
  for (const [key, box] of next) {
    const was = before.get(key);
    if (!was || (was.x === box.x && was.y === box.y)) continue;
    const off = offsets.get(key) ?? { x: 0, y: 0 };
    offsets.set(key, { x: off.x + box.x - was.x, y: off.y + box.y - was.y });
  }
  const moved = withBoxes(nodes, new Map([...next].map(([key, box]) => frameEntry(key, box))));
  return { ...f, nodes: moved, frames: framesOf(moved), offsets };
}

/** Applies a drag step: frames move with their contents, blocks move inside their view. */
function moveNodes(f: CanvasFlow, moves: { id: string; x: number; y: number }[]): CanvasFlow {
  const byId = new Map(f.nodes.map((n) => [n.id, n]));
  const frameMoves = new Map<string, Box>();
  const blockMoves = new Map<string, { id: string; x: number; y: number }[]>();
  for (const m of moves) {
    const n = byId.get(m.id);
    if (!n) continue;
    if (isViewNode(n)) frameMoves.set(n.data.pageView.key, { x: Math.round(m.x), y: Math.round(m.y), width: n.width ?? 0, height: n.height ?? 0 });
    else blockMoves.set(n.data.viewKey, [...(blockMoves.get(n.data.viewKey) ?? []), { ...m, id: plainId(n.data.viewKey, m.id) }]);
  }
  let nodes = f.nodes;
  const grown = new Map<string, Box>();
  for (const [key, list] of blockMoves) {
    const view = f.views.get(key);
    if (!view) continue;
    const viewNodes = new Map(view.nodes.map((n) => [n.id, n]));
    const boxes = viewBoxes(nodes, key);
    for (const m of list) {
      const box = boxes.get(m.id);
      if (!box) continue;
      // Whole pixels, as they are saved. Only a block dragged alone snaps to its wires.
      box.x = Math.round(m.x);
      box.y = Math.round(moves.length === 1 ? snapToWires(viewNodes, boxes, view.edges, m.id, m.y) : m.y);
    }
    const fitted = fitFrames(view.nodes, boxes, false);
    nodes = withBoxes(nodes, new Map([...fitted].map(([id, b]) => [canvasId(key, id), b])));
    // The view's frame grows to keep its content while dragging.
    const frame = f.frames.get(key);
    if (!frame) continue;
    const top = view.nodes.filter((n) => !n.parentFrame && fitted.has(n.id)).map((n) => fitted.get(n.id)!);
    const width = Math.max(frame.width, ...top.map((b) => Math.ceil(b.x + b.width + VIEW_PADDING.right)));
    const height = Math.max(frame.height, ...top.map((b) => Math.ceil(b.y + b.height + VIEW_PADDING.bottom)));
    if (width !== frame.width || height !== frame.height) grown.set(key, { ...frame, width, height });
  }
  return withFrames({ ...f, nodes }, nodes, new Map([...grown, ...frameMoves]));
}

interface DropResult {
  flow: CanvasFlow;
  /** What to save: view positions and frame places. */
  levels: LayoutFile['levels'];
  frames: LayoutFile['frames'];
}

/**
 * Blocks dropped in views `keys`: inline frames and the view frame hug their content (the content
 * stays where it is on screen), a hand-placed frame keeps its new place, and the automatic frames
 * are placed again around the new sizes.
 */
function dropBlocks(f: CanvasFlow, keys: string[]): DropResult {
  let nodes = f.nodes;
  const levels: LayoutFile['levels'] = {};
  const savedFrames: LayoutFile['frames'] = {};
  const hand = { ...f.hand };
  const next = new Map<string, Box>();
  for (const key of keys) {
    const view = f.views.get(key);
    const frame = f.frames.get(key);
    if (!view || !frame) continue;
    const boxes = fitFrames(view.nodes, viewBoxes(nodes, key), true);
    const top = view.nodes.filter((n) => !n.parentFrame && boxes.has(n.id)).map((n) => boxes.get(n.id)!);
    if (top.length) {
      const dx = VIEW_PADDING.left - Math.min(...top.map((b) => b.x));
      const dy = topPadding(f, key) - Math.min(...top.map((b) => b.y));
      for (const b of top) {
        b.x += dx;
        b.y += dy;
      }
      const box = {
        x: frame.x - dx,
        y: frame.y - dy,
        width: Math.ceil(Math.max(...top.map((b) => b.x + b.width)) + VIEW_PADDING.right),
        height: Math.ceil(Math.max(...top.map((b) => b.y + b.height)) + VIEW_PADDING.bottom),
      };
      next.set(key, box);
      if (hand[key] && (dx || dy)) {
        hand[key] = { x: box.x, y: box.y };
        savedFrames[key] = hand[key];
      }
    }
    nodes = withBoxes(nodes, new Map([...boxes].map(([id, b]) => [canvasId(key, id), b])));
    levels[key] = snapshot(boxes, view.nodes.map((n) => n.id));
  }
  // The frame moved opposite to its content: the content stays put, and so do its routes.
  const hugged = withBoxes(nodes, new Map([...next].map(([key, box]) => frameEntry(key, box))));
  const flow = replaceFrames({ ...f, nodes: hugged, frames: framesOf(hugged), hand });
  return { flow, levels, frames: savedFrames };
}

/** Frames dropped by hand: each moves down until it is clear of the others, and keeps its place. */
function dropFrames(f: CanvasFlow, keys: string[]): DropResult {
  const boxes = framesOf(f.nodes);
  const hand = { ...f.hand };
  const frames: LayoutFile['frames'] = {};
  for (const key of keys) {
    const box = boxes.get(key);
    if (!box) continue;
    const others = [...boxes].filter(([k]) => k !== key).map(([, b]) => b);
    while (others.some((o) => overlaps(box, o))) box.y += PLACE_STEP;
    hand[key] = { x: box.x, y: box.y };
    frames[key] = hand[key];
  }
  const moved = withFrames({ ...f, hand }, f.nodes, boxes);
  return { flow: replaceFrames(moved), levels: {}, frames };
}

/** Places the automatic frames again (hand-placed ones keep their place). */
function replaceFrames(f: CanvasFlow): CanvasFlow {
  const sizes = framesOf(f.nodes);
  const list = f.page.views
    .filter((v) => sizes.has(v.key))
    .map((v) => ({ key: v.key, parent: v.parent, kind: v.kind, width: sizes.get(v.key)!.width, height: sizes.get(v.key)!.height }));
  const places = placeFrames(list, f.hand);
  const next = new Map<string, Box>();
  for (const [key, at] of places) next.set(key, { ...sizes.get(key)!, x: at.x, y: at.y });
  return withFrames(f, f.nodes, next);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
