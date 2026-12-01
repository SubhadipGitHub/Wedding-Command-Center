import { describe, expect, it } from "vitest";
import {
  eventDetailsMessage,
  eventMapLink,
  fillTemplate,
  listNames,
  formatClock,
  formatEventDate,
  formatEventTime,
  guestEvents,
  type EventDetailsFields,
} from "./eventDetails";

const ev = (over: Partial<EventDetailsFields> & { event_id: string; name: string }): EventDetailsFields => ({
  event_date: null,
  start_time: null,
  end_time: null,
  venue_name: null,
  venue_address: null,
  venue_map_url: null,
  dress_code: null,
  ...over,
});

describe("formatEventDate", () => {
  it("spells out the weekday, day, month and year", () => {
    expect(formatEventDate("2026-12-10")).toBe("Thursday, 10 December 2026");
  });
  it("leaves an unreadable date as typed", () => {
    expect(formatEventDate("soon")).toBe("soon");
  });
});

describe("formatClock / formatEventTime", () => {
  it("reads a Postgres time as a 12-hour clock", () => {
    expect(formatClock("18:30:00")).toBe("6:30 PM");
    expect(formatClock("00:15")).toBe("12:15 AM");
    expect(formatClock("12:00")).toBe("12:00 PM");
    expect(formatClock("")).toBeNull();
    expect(formatClock("25:00")).toBeNull();
  });
  it("gives a range, an open end, or nothing", () => {
    expect(formatEventTime("18:30:00", "22:00:00")).toBe("6:30 PM – 10:00 PM");
    expect(formatEventTime("10:00", null)).toBe("10:00 AM onwards");
    expect(formatEventTime(null, "22:00")).toBeNull();
  });
});

describe("eventMapLink", () => {
  it("prefers a pasted map link", () => {
    expect(eventMapLink({ venue_name: "Hall", venue_address: "1 Road", venue_map_url: " https://maps.app.goo.gl/x " })).toBe(
      "https://maps.app.goo.gl/x"
    );
  });
  it("searches the venue name and address when there's no link", () => {
    expect(eventMapLink({ venue_name: "Dutta Bari", venue_address: "12 Lake Road, Kolkata", venue_map_url: null })).toBe(
      "https://www.google.com/maps/search/?api=1&query=Dutta%20Bari%2C%2012%20Lake%20Road%2C%20Kolkata"
    );
  });
  it("doesn't search a venue name on its own", () => {
    expect(eventMapLink({ venue_name: "Dutta Bari", venue_address: null, venue_map_url: null })).toBeNull();
  });
});

describe("guestEvents", () => {
  const events = [
    ev({ event_id: "reception", name: "Reception", event_date: "2026-12-12" }),
    ev({ event_id: "haldi", name: "Haldi", event_date: "2026-12-10", start_time: "09:00" }),
    ev({ event_id: "sangeet", name: "Sangeet", event_date: "2026-12-10", start_time: "19:00" }),
  ];
  it("keeps only the guest's ceremonies, earliest first, and skips stale slugs", () => {
    const got = guestEvents({ events_invited: ["reception", "sangeet", "gone", "haldi"] }, events);
    expect(got.map((e) => e.event_id)).toEqual(["haldi", "sangeet", "reception"]);
  });
  it("is empty for a guest invited to nothing", () => {
    expect(guestEvents({ events_invited: null }, events)).toEqual([]);
  });
});

describe("eventDetailsMessage", () => {
  it("lists every ceremony with what's known about it", () => {
    const msg = eventDetailsMessage({
      name: " Rina ",
      signOff: "Subhadip & Sneha",
      events: [
        ev({
          event_id: "reception",
          name: "Reception",
          event_date: "2026-12-12",
          start_time: "19:30:00",
          end_time: "23:00:00",
          venue_name: "The Grand",
          venue_address: "Chowringhee, Kolkata",
          venue_map_url: "https://maps.app.goo.gl/abc",
          dress_code: "Indo-western",
        }),
        ev({ event_id: "haldi", name: "Haldi", event_date: "2026-12-10", start_time: "09:00" }),
      ],
    });
    expect(msg).toBe(
      [
        "Hi Rina! 🙏 Here are the details for Haldi and Reception:",
        "",
        "*Haldi*",
        "Date: Thursday, 10 December 2026",
        "Time: 9:00 AM onwards",
        "",
        "*Reception*",
        "Date: Saturday, 12 December 2026",
        "Time: 7:30 PM – 11:00 PM",
        "Venue: The Grand, Chowringhee, Kolkata",
        "Map: https://maps.app.goo.gl/abc",
        "Dress code: Indo-western",
        "",
        "We look forward to celebrating with you.",
        "— Subhadip & Sneha",
      ].join("\n")
    );
  });

  it("names a single ceremony and drops a missing sign-off", () => {
    const msg = eventDetailsMessage({ name: "Arnab", events: [ev({ event_id: "biye", name: "Biye" })] });
    expect(msg).toBe(["Hi Arnab! 🙏 Here are the details for Biye:", "", "*Biye*", "", "We look forward to celebrating with you."].join("\n"));
  });

  it("uses the family's own wording for the message and each ceremony", () => {
    const msg = eventDetailsMessage({
      name: "Rina",
      signOff: "Subhadip & Sneha",
      template: {
        message: "Namaskar {{name}},\n\n{{events}}\n\nWith love, {{couple}}",
        item: "{{event}} — {{date}}\nWhen: {{time}}\nNote: {{note}}",
      },
      events: [ev({ event_id: "biye", name: "Biye", event_date: "2026-12-11", guest_note: "Lagna at 9:12 PM" })],
    });
    expect(msg).toBe("Namaskar Rina,\n\nBiye — Friday, 11 December 2026\nNote: Lagna at 9:12 PM\n\nWith love, Subhadip & Sneha");
  });

  it("falls back to the built-in wording for a blank box", () => {
    const own = eventDetailsMessage({ name: "Rina", events: [ev({ event_id: "biye", name: "Biye" })], template: { message: "  ", item: null } });
    const builtIn = eventDetailsMessage({ name: "Rina", events: [ev({ event_id: "biye", name: "Biye" })] });
    expect(own).toBe(builtIn);
  });
});

describe("fillTemplate", () => {
  it("drops a line whose placeholders are all empty, and keeps one with any filled", () => {
    expect(fillTemplate("A: {{a}}\nB: {{b}}\n{{a}}{{c}}", { a: "", b: "2", c: "3" })).toBe("B: 2\n3");
  });
  it("leaves an unknown placeholder as typed", () => {
    expect(fillTemplate("Hi {{nmae}}", { name: "Rina" })).toBe("Hi {{nmae}}");
  });
  it("collapses the blank lines a dropped line leaves behind", () => {
    expect(fillTemplate("\nTop\n\n{{x}}\n\nEnd\n", { x: "" })).toBe("Top\n\nEnd");
  });
});

describe("listNames", () => {
  it("joins names the way a sentence would", () => {
    expect(listNames(["Haldi"])).toBe("Haldi");
    expect(listNames(["Haldi", "Biye"])).toBe("Haldi and Biye");
    expect(listNames(["Haldi", "Sangeet", "Biye"])).toBe("Haldi, Sangeet and Biye");
  });

  it("doesn't repeat a venue name the address already starts with", () => {
    const msg = eventDetailsMessage({
      name: "Rina",
      events: [ev({ event_id: "biye", name: "Biye", venue_name: "Dutta Bari", venue_address: "Dutta Bari, 12 Lake Road" })],
    });
    expect(msg).toContain("Venue: Dutta Bari, 12 Lake Road\n");
  });

  it("sends nothing when there are no ceremonies", () => {
    expect(eventDetailsMessage({ name: "Rina", events: [] })).toBeNull();
  });
});
