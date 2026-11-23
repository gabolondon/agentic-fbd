import { useEffect, useState, type RefObject } from 'react';
import { useStoreApi } from '@xyflow/react';

// Two zoom stages (design spec §5.4): Read when close in, Map when far out. The switch is a style
// change with no new layout, and the gap between the two thresholds keeps it from flickering.

export type ZoomStage = 'map' | 'read';

/** Below this zoom the page turns into a map. */
export const MAP_BELOW = 0.35;
/** Above this zoom the map turns back into a page to read. */
export const READ_ABOVE = 0.42;

/** The stage at a zoom, given the stage before: between the thresholds it holds. */
export function nextStage(prev: ZoomStage, zoom: number): ZoomStage {
  if (zoom < MAP_BELOW) return 'map';
  if (zoom > READ_ABOVE) return 'read';
  return prev;
}

/** The zoom stage of the canvas. Re-renders only when the stage changes, not on every zoom tick. */
export function useZoomStage(): ZoomStage {
  const store = useStoreApi();
  const [stage, setStage] = useState<ZoomStage>(() => nextStage('read', store.getState().transform[2]));
  useEffect(() => {
    setStage((prev) => nextStage(prev, store.getState().transform[2]));
    return store.subscribe((s) => setStage((prev) => nextStage(prev, s.transform[2])));
  }, [store]);
  return stage;
}

/**
 * Writes the zoom to `--lb-zoom` on an element, straight to the DOM, so CSS can keep things at a
 * fixed size on screen (frame names on the map) without re-rendering the app on every zoom tick.
 */
export function useZoomVariable(ref: RefObject<HTMLElement | null>): void {
  const store = useStoreApi();
  useEffect(() => {
    let last = NaN;
    const write = (zoom: number) => {
      if (zoom === last) return;
      last = zoom;
      ref.current?.style.setProperty('--lb-zoom', String(zoom));
    };
    write(store.getState().transform[2]);
    return store.subscribe((s) => write(s.transform[2]));
  }, [store, ref]);
}
