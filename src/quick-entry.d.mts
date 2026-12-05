import type { Calendar } from "./types";
export interface QuickDate {
  from: number;
  to: number;
  phrase: string;
  date: string;
}
export function parseQuickDate(text: string, now?: Date): QuickDate | null;
export interface QuickTime {
  from: number;
  to: number;
  phrase: string;
  /** "all day", "whole day", … */
  allDay?: boolean;
  /** Wall-clock "HH:mm". */
  start?: string;
  end?: string;
  endNextDay?: boolean;
}
export function withoutDatePhrase(
  text: string,
  ...matches: ({ from: number; to: number } | null)[]
): string;
export function maskPhrase(
  text: string,
  match: { from: number; to: number } | null,
): string;
export function parseQuickTime(text: string): QuickTime | null;
export function findCalendars(calendars: Calendar[], query: string): Calendar[];
export function calendarMention(
  text: string,
  caret: number,
): { from: number; to: number; query: string } | null;
