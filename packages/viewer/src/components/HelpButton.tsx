import { useEffect, useRef, useState } from 'react';
import { KIND_ICON, KIND_LABEL } from './nodes.tsx';

// The ? button in the top bar (design spec §5.5): the legend and the keyboard shortcuts.

const KINDS = ['trigger', 'function', 'state', 'decision', 'external', 'result', 'instance', 'group'] as const;

const SHORTCUTS: [string, string][] = [
  ['Click', 'Select; a block opens its panel'],
  ['Double-click', 'Fit a view, or go into a block'],
  ['Esc', 'One step back'],
  ['Shift+1', 'Fit the page'],
  ['Shift+2', 'Fit the current view'],
  ['⌘/Ctrl+A', 'Select all in the current view'],
  ['Shift-drag', 'Select a box'],
  ['Drag', 'Move blocks; a frame by its name'],
];

export function HelpButton({ design }: { design: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // The popover closes on Esc and on a click outside it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    const onDown = (e: MouseEvent): void => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  return (
    <div className="lb-help" ref={wrap}>
      <button
        className={`lb-icon-button${open ? ' lb-on' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label="Legend and shortcuts"
        aria-expanded={open}
        title="Legend and shortcuts"
      >
        ?
      </button>
      {open && (
        <div className="lb-popover lb-help-popover" role="dialog" aria-label="Legend and shortcuts">
          <div className="lb-help-section">Legend</div>
          <div className="lb-legend-grid">
            {KINDS.map((k) => (
              <span key={k} className="lb-legend-item">
                <span className={`lb-tree-icon lb-k-${k}`}>{KIND_ICON[k]}</span>
                {KIND_LABEL[k]}
              </span>
            ))}
            <span className="lb-legend-item">
              <span className="lb-tree-icon lb-layer-frame">#</span>
              View
            </span>
          </div>
          <div className="lb-legend-lines">
            {design && (
              <>
                <span><i className="lb-swatch lb-swatch-new" />new</span>
                <span><i className="lb-swatch lb-swatch-mod" />modified</span>
                <span><i className="lb-swatch lb-swatch-removed" />removed</span>
              </>
            )}
            <span><i className="lb-swatch lb-swatch-warn" />type meaning differs</span>
            <span><i className="lb-swatch lb-swatch-error" />type mismatch</span>
          </div>
          <div className="lb-help-section">Shortcuts</div>
          <dl className="lb-shortcuts">
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys}>
                <dt>
                  <kbd>{keys}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p className="lb-legend-hint">Far out, the page becomes a map.</p>
        </div>
      )}
    </div>
  );
}
