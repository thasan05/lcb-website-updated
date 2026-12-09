import eventsData from "./data/events.json";

export type EventStatus = "upcoming" | "past" | "live";

export type Event = {
  id: string;
  title: string;
  description: string;
  date: string;
  dateLabel: string;
  location: string;
  format: "Online" | "On-Campus" | "Hybrid";
  status: EventStatus;
  speaker?: { name: string; role: string };
  partner?: string;
  image: string;
  href?: string;
  /** undefined / true = published; false = draft (hidden from public site) */
  published?: boolean;
};

// ── HOW TO UPDATE EVENTS ──────────────────────────────────────────────────────
//
// Use the Admin Panel at /admin  →  Events
//
// Manual edit:  src/content/data/events.json
//   - Add a new object, set  "status": "upcoming"  or  "status": "past"
//   - Upcoming sorts ascending (next event first)
//   - Past sorts descending (most recent past first)
//
// ─────────────────────────────────────────────────────────────────────────────

export const events = eventsData as Event[];

/**
 * Status as visitors should see it: an event whose date has passed is "past"
 * even if nobody flipped it in the admin panel. Dates are compared at the end
 * of the event day in Bangladesh time (UTC+6).
 */
export function effectiveEventStatus(e: Pick<Event, "date" | "status">, now = new Date()): EventStatus {
  if (e.status === "past") return "past";
  const end = new Date(`${e.date.slice(0, 10)}T23:59:59+06:00`);
  return !Number.isNaN(end.getTime()) && end < now ? "past" : e.status;
}
