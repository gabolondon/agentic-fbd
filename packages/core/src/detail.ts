import type { Detail, LogicDoc } from './format.ts';

// Detail levels (design spec §4): lowest first, so an index compares two levels.
export const DETAILS: readonly Detail[] = ['story', 'flow', 'full'];

/** A story level past this many blocks gets the too-many-blocks notice. */
export const STORY_MAX_BLOCKS = 12;

/** The file's level. A file without one is full, so every 0.1 file reads as before. */
export function detailOf(doc: LogicDoc): Detail {
  return doc.subject.detail ?? 'full';
}

/** The level to show: the wanted one, never above what the file holds. */
export function clampDetail(wanted: Detail | undefined, file: Detail): Detail {
  if (wanted === undefined) return file;
  return DETAILS.indexOf(wanted) <= DETAILS.indexOf(file) ? wanted : file;
}

/** The request the viewer hands the agent to add detail to a file. */
export function raiseRequest(filePath: string, to: Detail): string {
  return `Raise ${filePath} to ${to} detail`;
}
