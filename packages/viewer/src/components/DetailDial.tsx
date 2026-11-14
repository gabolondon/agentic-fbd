import { useEffect, useRef, useState } from 'react';
import { DETAILS, raiseRequest, type Detail } from '@agentic-fbd/core';
import { useCopy } from './SidePanel.tsx';

// The Detail dial in the top bar (design spec §4.7). A level at or below the file's is a view of
// the same file; a level above it cannot be shown, so it opens a popover with the request that
// asks the agent to add the detail, as an unexplored group does.

interface Props {
  /** The level the file was written at. */
  fileDetail: Detail;
  /** The level on screen. */
  value: Detail;
  /** The file path the request names. */
  filePath: string;
  onChange: (detail: Detail) => void;
}

export const DETAIL_LABEL: Record<Detail, string> = { story: 'Story', flow: 'Flow', full: 'Full' };

const above = (a: Detail, b: Detail): boolean => DETAILS.indexOf(a) > DETAILS.indexOf(b);

export function DetailDial({ fileDetail, value, filePath, onChange }: Props) {
  const [asked, setAsked] = useState<Detail | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [copied, copy] = useCopy();

  // The popover closes on Esc and on a click outside the dial.
  useEffect(() => {
    if (!asked) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // Esc closes the popover and nothing else (not the panel, not the level).
      e.stopPropagation();
      setAsked(null);
    };
    const onDown = (e: MouseEvent): void => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setAsked(null);
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [asked]);

  // A file raised past the asked level makes the popover moot.
  useEffect(() => {
    if (asked && !above(asked, fileDetail)) setAsked(null);
  }, [asked, fileDetail]);

  const pick = (d: Detail): void => {
    if (above(d, fileDetail)) {
      setAsked((a) => (a === d ? null : d));
      return;
    }
    setAsked(null);
    if (d !== value) onChange(d);
  };

  const request = asked ? raiseRequest(filePath, asked) : '';
  return (
    <div className="lb-dial" ref={wrap}>
      <div className="lb-segmented" role="group" aria-label="Detail">
        {DETAILS.map((d) => (
          <button
            key={d}
            className={`${value === d ? 'lb-on' : ''}${above(d, fileDetail) ? ' lb-dial-above' : ''}`.trim()}
            aria-pressed={value === d}
            aria-expanded={above(d, fileDetail) ? asked === d : undefined}
            onClick={() => pick(d)}
          >
            {DETAIL_LABEL[d]}
          </button>
        ))}
      </div>
      {asked && (
        <div className="lb-popover" role="dialog" aria-label="Ask for more detail">
          <p>This diagram was written at {DETAIL_LABEL[fileDetail]} detail. Ask the agent to add more:</p>
          <code className="lb-request">{request}</code>
          <button className="lb-button" onClick={() => copy(request)}>
            {copied ? 'Copied' : 'Copy for agent'}
          </button>
        </div>
      )}
    </div>
  );
}
