import type { Event, EventStatus } from "./events";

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
