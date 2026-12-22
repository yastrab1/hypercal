import type { Calendar } from "./types";
export interface QuickDate {
  from: number;
  to: number;
  phrase: string;
  date: string;
  /** Last day, when the title names a range. */
  endDate?: string;
}
export function parseQuickDateRange(text: string, now?: Date): QuickDate | null;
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
interface Phrase {
  from: number;
  to: number;
  phrase: string;
}
export type RepeatUnit = "day" | "week" | "month" | "year";
export interface QuickRepeat extends Phrase {
  every: number;
  unit: RepeatUnit;
  /** RFC 5545 weekday codes, e.g. ["MO", "WE"]. */
  days: string[];
  keep: boolean;
}
export interface RepeatEnd {
  until?: string;
  count?: number;
}
export interface QuickEntry {
  tags: (Phrase & { name: string })[];
  reminder: (Phrase & { minutes: number | null }) | null;
  repeat: QuickRepeat | null;
  repeatEnd: (Phrase & RepeatEnd) | null;
  duration: (Phrase & { minutes?: number; days?: number }) | null;
  time: QuickTime | null;
  date: QuickDate | null;
}
export type QuickKind =
  | "tags"
  | "reminder"
  | "repeat"
  | "duration"
  | "time"
  | "date";
export function parseQuickRepeat(text: string): QuickRepeat | null;
export function parseQuickRepeatEnd(
  text: string,
  start: string,
  now?: Date,
): (Phrase & RepeatEnd) | null;
export function parseQuickDuration(text: string): QuickEntry["duration"];
export function parseQuickReminder(text: string): QuickEntry["reminder"];
export function parseQuickTags(text: string): QuickEntry["tags"];
export function describeRepeat(
  repeat: { every: number; unit: RepeatUnit; days?: string[] } & RepeatEnd,
): string;
export function firstRepeatDay(date: string, days?: string[]): string;
export function parseQuickEntry(
  text: string,
  options?: {
    now?: Date;
    start?: string;
    literal?: Partial<Record<QuickKind, boolean>>;
  },
): QuickEntry;
export function quickEntryTitle(text: string, entry: QuickEntry): string;
