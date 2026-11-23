import { useEffect, useMemo, useRef, useState } from 'react';
import type { LogicDoc } from '@agentic-fbd/core';
import { frameId } from '../layout/page.ts';
import type { LayerRow } from '../state/layers.ts';
import type { DiagramFile } from '../state/useDocument.ts';
import { KIND_ICON, KIND_LABEL } from './nodes.tsx';

// The left bar (design spec §5.5): the page title and mode, the diagrams of the folder (Pages),
// and the tree of the page on screen (Layers), built from the same page as the frames.

interface Props {
  doc: LogicDoc;
  /** buildLayers of the page on the canvas. */
  rows: LayerRow[];
  /** The view the camera is on, or null while the whole page is fitted. */
  currentView: string | null;
  /** Canvas id of the selected block or frame. */
  selected: string | null;
  showChanges: boolean;
  /** The diagrams in the same folder, and the one on screen. */
  files: DiagramFile[];
  currentFile: string;
  onOpenFile: (file: string) => void;
  onRowClick: (row: LayerRow) => void;
  onRowDoubleClick: (row: LayerRow) => void;
}

/** The canvas id a row stands for: a view's frame, or the block or inline group. */
const canvasOf = (row: LayerRow): string => (row.kind === 'view' ? frameId(row.viewKey) : row.key);

/** Open until the reader closes it: the top view and inline groups; other views start closed. */
const openByDefault = (row: LayerRow): boolean => (row.kind === 'view' ? row.viewKey === '' : true);

/** The keys of the rows that lead to the first row matching `hit`, the row itself included. */
function pathTo(rows: LayerRow[], hit: (r: LayerRow) => boolean): string[] | null {
  for (const r of rows) {
    if (hit(r)) return [r.key];
    const inner = pathTo(r.children, hit);
    if (inner) return [r.key, ...inner];
  }
  return null;
}

export function LeftBar({ doc, rows, currentView, selected, showChanges, files, currentFile, onOpenFile, onRowClick, onRowDoubleClick }: Props) {
  /** The rows the reader opened (true) or closed (false) with the arrow. */
  const [toggled, setToggled] = useState<Map<string, boolean>>(new Map());
  const selectedRow = useRef<HTMLDivElement>(null);

  const currentPath = useMemo(() => (currentView === null ? null : pathTo(rows, (r) => r.kind === 'view' && r.viewKey === currentView)), [rows, currentView]);
  const selectedPath = useMemo(() => (selected === null ? null : pathTo(rows, (r) => canvasOf(r) === selected)), [rows, selected]);

  // The current view opens by itself, and so does the way to the selected row.
  useEffect(() => {
    const keys = [...(currentPath ?? []), ...(selectedPath?.slice(0, -1) ?? [])];
    if (!keys.length) return;
    setToggled((prev) => (keys.every((k) => prev.get(k) === true) ? prev : new Map([...prev, ...keys.map((k) => [k, true] as const)])));
  }, [currentPath, selectedPath]);

  // The selected row comes into sight in the tree, once the rows above it have opened.
  const scrollTo = useRef<string | null>(null);
  useEffect(() => {
    scrollTo.current = selected;
  }, [selected]);
  useEffect(() => {
    if (scrollTo.current === null || !selectedRow.current) return;
    scrollTo.current = null;
    selectedRow.current.scrollIntoView?.({ block: 'nearest' });
  });

  const isOpen = (row: LayerRow): boolean => toggled.get(row.key) ?? openByDefault(row);
  const toggle = (row: LayerRow): void => setToggled((prev) => new Map(prev).set(row.key, !isOpen(row)));

  const renderRows = (items: LayerRow[], depth: number) =>
    items.map((row) => {
      const view = row.kind === 'view';
      const current = view && row.viewKey === currentView;
      const isSelected = selected !== null && canvasOf(row) === selected;
      const open = isOpen(row);
      const kindLabel = row.kind === 'view' ? 'View' : KIND_LABEL[row.kind];
      return (
        <li key={row.key}>
          <div
            className={`lb-tree-row lb-layer${view ? ' lb-layer-view' : ''}${current ? ' lb-layer-current' : ''}${isSelected ? ' lb-layer-selected' : ''}`}
            style={{ paddingLeft: 6 + depth * 14 }}
            ref={isSelected ? selectedRow : undefined}
          >
            {row.children.length > 0 ? (
              <button className="lb-tree-toggle" onClick={() => toggle(row)} aria-label={open ? 'Collapse' : 'Expand'} aria-expanded={open}>
                {open ? '▾' : '▸'}
              </button>
            ) : (
              <span className="lb-tree-toggle" />
            )}
            <button
              className="lb-tree-item"
              onClick={() => onRowClick(row)}
              onDoubleClick={() => onRowDoubleClick(row)}
              title={`${row.label} · ${kindLabel}\nClick to select, double-click to ${view ? 'fit it' : 'center on it'}`}
              aria-current={current ? 'location' : undefined}
            >
              {row.kind === 'view' ? (
                // A reusable block's view keeps the reusable block icon, as its frame name does.
                row.viewKey.startsWith('type:') && !row.viewKey.includes('/') ? (
                  <span className="lb-tree-icon lb-k-instance">{KIND_ICON.instance}</span>
                ) : (
                  <span className="lb-tree-icon lb-layer-frame">#</span>
                )
              ) : (
                <span className={`lb-tree-icon lb-k-${row.kind}`}>{KIND_ICON[row.kind]}</span>
              )}
              <span className={`lb-tree-label${row.unexplored ? ' lb-tree-unexplored' : ''}`}>{row.label}</span>
              {showChanges && row.mark && <span className={`lb-tree-dot lb-tree-mark-${row.mark}`} title={row.mark} />}
              {row.risk && <span className="lb-tree-dot lb-tree-risk" title="Open risk" />}
            </button>
          </div>
          {row.children.length > 0 && open && <ul>{renderRows(row.children, depth + 1)}</ul>}
        </li>
      );
    });

  const design = doc.subject.mode === 'design';
  // Pages is always shown, also before the folder listing arrives.
  const pages = files.some((f) => f.file === currentFile) ? files : [...files, { file: currentFile, title: doc.subject.title, opened: false, draft: false }];
  return (
    <nav className="lb-left" aria-label="Pages and layers">
      <div className="lb-left-head">
        <h2>{doc.subject.title}</h2>
        <span className={`lb-mode-chip lb-mode-${doc.subject.mode}`}>{design ? 'Design' : 'Understand'}</span>
      </div>
      <div className="lb-left-section">Pages</div>
      <ul className="lb-pages">
        {pages.map((f) => {
          const here = f.file === currentFile;
          return (
            <li key={f.file}>
              <button
                className={`lb-page${here ? ' lb-page-current' : ''}`}
                onClick={() => onOpenFile(f.file)}
                title={`${f.title}\n${f.file}`}
                aria-current={here ? 'page' : undefined}
              >
                <span className="lb-page-icon">{here ? '●' : '○'}</span>
                <span className="lb-page-title">{f.title}</span>
                {f.draft && <span className="lb-draft-dot" title="Unsaved edits" />}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="lb-left-section">Layers</div>
      <ul className="lb-tree lb-layers">{renderRows(rows, 0)}</ul>
    </nav>
  );
}
