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
  guestStays,
  stayBlock,
  type EventDetailsFields,
} from "./eventDetails";
import type { Assignment, RoomBooking } from "./types";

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

describe("guestStays", () => {
  const booking = (over: Partial<RoomBooking> & { id: string; hotel_id: string }): RoomBooking => ({
    vendor_id: null,
    start_date: "2026-12-10",
    end_date: "2026-12-12",
    rooms_booked: 5,
    booking_confirmation: null,
    payment_status: "pending",
    notes: null,
    total_cost: null,
    amount_paid: 0,
    room_capacity: 3,
    ...over,
  });
  const row = (over: Partial<Assignment> & { id: string; room_booking_id: string }): Assignment => ({
    guest_id: null,
    party_id: null,
    slot_number: null,
    assignment_date: null,
    room_label: null,
    notes: null,
    headcount: null,
    ...over,
  });
  const bookings = [booking({ id: "b1", hotel_id: "h1" }), booking({ id: "b2", hotel_id: "h2", start_date: "2026-12-13", end_date: "2026-12-14" })];
  const hotels = [
    { id: "h1", name: "Hotel Elgin", location: "Park Street, Kolkata" },
    { id: "h2", name: "Airport Inn", location: "https://maps.app.goo.gl/inn" },
  ];

  it("merges the guest's and their party's rooms at one hotel into one stay", () => {
    const stays = guestStays(
      { id: "g1", party_id: "p1" },
      [
        row({ id: "a1", room_booking_id: "b1", party_id: "p1", slot_number: 3 }),
        row({ id: "a2", room_booking_id: "b1", guest_id: "g1", slot_number: 2 }),
        row({ id: "a3", room_booking_id: "b1", party_id: "other", slot_number: 4 }),
        row({ id: "a4", room_booking_id: "b1", reserved_for: "bride", slot_number: 1 }),
      ],
      bookings,
      hotels
    );
    expect(stays).toEqual([
      { hotel: "Hotel Elgin", location: "Park Street, Kolkata", rooms: ["2", "3"], firstNight: "2026-12-10", lastNight: "2026-12-12" },
    ]);
  });

  it("splits nights that aren't consecutive, and keeps hotels apart", () => {
    const stays = guestStays(
      { id: "g1", party_id: null },
      [
        row({ id: "a1", room_booking_id: "b1", guest_id: "g1", assignment_date: "2026-12-10", room_label: "Suite 1" }),
        row({ id: "a2", room_booking_id: "b1", guest_id: "g1", assignment_date: "2026-12-12", room_label: "Suite 1" }),
        row({ id: "a3", room_booking_id: "b2", guest_id: "g1" }),
      ],
      bookings,
      hotels
    );
    expect(stays.map((s) => [s.hotel, s.firstNight, s.lastNight])).toEqual([
      ["Hotel Elgin", "2026-12-10", "2026-12-10"],
      ["Hotel Elgin", "2026-12-12", "2026-12-12"],
      ["Airport Inn", "2026-12-13", "2026-12-14"],
    ]);
  });

  it("is empty for a guest with no room", () => {
    expect(guestStays({ id: "g9", party_id: null }, [row({ id: "a1", room_booking_id: "b1", guest_id: "g1" })], bookings, hotels)).toEqual([]);
  });
});

describe("stayBlock", () => {
  it("gives the hotel, rooms, check-in, the morning they leave, and a map link", () => {
    expect(
      stayBlock([{ hotel: "Hotel Elgin", location: "Park Street, Kolkata", rooms: ["2", "3"], firstNight: "2026-12-10", lastNight: "2026-12-12" }])
    ).toBe(
      [
        "*Where you're staying*",
        "Hotel: Hotel Elgin, Park Street, Kolkata",
        "Rooms: 2 and 3",
        "Check-in: Thursday, 10 December 2026",
        "Check-out: Sunday, 13 December 2026",
        "Map: https://www.google.com/maps/search/?api=1&query=Hotel%20Elgin%2C%20Park%20Street%2C%20Kolkata",
      ].join("\n")
    );
  });
  it("uses a pasted map link as the map and leaves out an unnumbered room", () => {
    expect(
      stayBlock([{ hotel: "Airport Inn", location: "https://maps.app.goo.gl/inn", rooms: [], firstNight: "2026-12-13", lastNight: "2026-12-13" }])
    ).toBe(
      [
        "*Where you're staying*",
        "Hotel: Airport Inn",
        "Check-in: Sunday, 13 December 2026",
        "Check-out: Monday, 14 December 2026",
        "Map: https://maps.app.goo.gl/inn",
      ].join("\n")
    );
  });
  it("is empty with no stay", () => {
    expect(stayBlock([])).toBe("");
  });
});

describe("eventDetailsMessage with a stay", () => {
  const stays = [{ hotel: "Hotel Elgin", location: null, rooms: ["204"], firstNight: "2026-12-10", lastNight: "2026-12-10" }];
  const stayText = ["*Where you're staying*", "Hotel: Hotel Elgin", "Room: 204", "Check-in: Thursday, 10 December 2026", "Check-out: Friday, 11 December 2026"].join("\n");

  it("puts the stay between the ceremonies and the sign-off", () => {
    const msg = eventDetailsMessage({ name: "Arnab", events: [ev({ event_id: "biye", name: "Biye" })], signOff: "S & S", stays });
    expect(msg).toBe(
      ["Hi Arnab! 🙏 Here are the details for Biye:", "", "*Biye*", "", stayText, "", "We look forward to celebrating with you.", "— S & S"].join("\n")
    );
  });

  it("adds the stay after the ceremonies in wording that doesn't mention it", () => {
    const msg = eventDetailsMessage({
      name: "Rina",
      events: [ev({ event_id: "biye", name: "Biye" })],
      template: { message: "Namaskar {{name}},\n{{events}}\nWith love" },
      stays,
    });
    expect(msg).toBe(`Namaskar Rina,\n*Biye*\n\n${stayText}\nWith love`);
  });

  it("honours where the family put {{stay}}", () => {
    const msg = eventDetailsMessage({
      name: "Rina",
      events: [ev({ event_id: "biye", name: "Biye" })],
      template: { message: "{{stay}}\n\n{{events}}" },
      stays,
    });
    expect(msg).toBe(`${stayText}\n\n*Biye*`);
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
