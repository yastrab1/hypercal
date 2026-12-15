export type Layout = "day" | "week" | "month" | "year";
export interface Calendar {
  id: string;
  name: string;
  color: string;
  readOnly: boolean;
  source: "google" | "ical" | "demo";
  primary?: boolean;
  owned?: boolean;
}
export interface TagCriterion {
  calendarMode: "any" | "only" | "except";
  calendarIds: string[];
  include: string;
  exclude: string;
}
export interface Tag {
  rule?: {
    mode: "event" | "automatic";
    calendarIds: string[];
    include: string;
    exclude: string;
    criteria?: TagCriterion[];
  };
  name: string;
  color: string;
}
export interface CalendarEvent {
  tags?: string[];
  id: string;
  calendarId: string;
  title: string;
  description: string;
  location: string;
  start: string;
  end: string;
  allDay: boolean;
  readOnly: boolean;
  source: "google" | "ical" | "demo";
  color?: string | null;
  timeZone?: string;
  reminderMinutes?: number | null;
  useDefaultReminders?: boolean;
  etag?: string;
  recurring?: boolean;
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string; timeZone?: string };
  scope?: "instance" | "all" | "following";
  htmlLink?: string;
}
export interface SavedView {
  continuousScroll?: boolean;
  continuousScrollWeb?: boolean;
  continuousScrollPhone?: boolean;
  isDefault?: boolean;
  id: string;
  name: string;
  layout: Layout;
  calendarIds: string[];
  include: string;
  exclude: string;
  hideAllDay: boolean;
}
export interface Session {
  notificationDefault?: string;
  sidebarOrder?: string[];
  connected: boolean;
  configured: boolean;
  user: { id: string; email: string } | null;
  csrf: string;
  appUrl: string;
}
