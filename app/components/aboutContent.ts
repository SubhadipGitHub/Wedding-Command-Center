// What the About panel says for each tab.
//
// These explanations used to sit on the page: a paragraph under every title,
// a caveat beside every row of tiles, three or four lines over every table.
// That was a third of a laptop screen before the first number. The page now
// keeps a one-tap (i) beside each heading, and the whole account of what the
// tab is for and how every figure on it is counted is collected here, one
// panel per tab.
//
// The wording is the wording those notes already had. A count explained one
// way on the tile and another way here would be worse than no About at all.
// When you change how a number is counted, change it here too.
//
// Keys match TAB_META in app/page.tsx. The first line of the panel is that
// tab's `help`, so it is not repeated here.

export type AboutSection = { title: string; body: string[] };

export const ABOUT: Record<string, AboutSection[]> = {
  overview: [
    {
      title: "Invitations",
      body: [
        "People, not rows — one invitation can stand for a whole family, and rooms and plates are sized from that number. Overview counts the whole wedding, whatever the Guests tab is filtered to.",
        "Not sent: still draft, nobody has been handed their link yet. Awaiting reply: their link has gone out and they haven't answered — these are the people to chase. Confirmed: seats set aside for the guests who said yes; where they replied with fewer people, the smaller number is shown underneath. Declined: their seats are free again.",
      ],
    },
    {
      title: "Accommodation",
      body: [
        "Counted out of the confirmed only. A bed held for someone who hasn't replied is a guess, so it is not counted. In Rooms mode, people are turned into rooms at the room capacity you set, and each party is rounded up on its own because a party never shares with another.",
        "Stay not answered: confirmed and travelling in, but the accommodation question is still blank. If the rest say yes: rooms asked for by people who haven't replied — what lands if every outstanding invitation comes back a yes.",
      ],
    },
    {
      title: "Money",
      body: [
        "Tracked on vendors only. A room booking inherits its cost from the vendor it's linked to, so nothing is counted twice — and an unlinked booking is counted nowhere. The paid share is only as complete as the vendor list.",
      ],
    },
    {
      title: "Readiness",
      body: [
        "How much of the plan is actually filled in, weighed so a night short of rooms counts for more than a missing start time. Checks that can't be judged yet are left out. Click Plan complete to jump to what's open.",
      ],
    },
    {
      title: "What needs you",
      body: [
        "Worked out from what's on the list right now, worst first. Nothing there changes anything on its own — each one takes you to the list that answers it.",
      ],
    },
    {
      title: "Every number is a way in",
      body: ["Click any number to open the list behind it, already filtered to those guests, vendors or rides."],
    },
  ],
  calendar: [
    {
      title: "Reading it",
      body: [
        "Bookings: each row is a booking; shaded cells are the nights it covers. Cell text is rooms in use / rooms booked, and colour follows payment status (green paid, amber partial, red pending).",
        "Beds by night: beds wanted against beds already held, one column per night. Wanted counts confirmed guests who asked for a room, on every night their invited ceremonies span. Held counts the people actually assigned to a room that night — a whole-stay assignment covers every night of its booking.",
        "Click a date to see every hotel and room booked for that night, and who sleeps in each. Click a room to put someone in it for that night only or for the whole booking.",
      ],
    },
  ],
  rooms: [
    {
      title: "The numbers",
      body: [
        "Room-nights booked counts every room × every night it's booked for (or, with a night picked, the rooms booked that night). With someone in and Empty split those; empty rooms are worth a look before you book another. Spare beds are free beds in rooms that already have someone — space to share.",
      ],
    },
    {
      title: "Room map",
      body: [
        "Every booked room, hotel by hotel. Pick a night to see exactly who sleeps where that night, or All nights for the whole picture — the bar under each room is its nights, filled or not.",
        "Click a room to put a party, a guest, or the bride or groom in it, for that night or the whole booking. A room with beds to spare can be shared.",
      ],
    },
    {
      title: "Timeline",
      body: [
        "Every booking as a bar across its nights, with the number still free in each night and a row adding up every hotel. Green is plenty, amber is a few left, red is full. Switch Rooms / Beds to count free beds instead. Click a night of a bar to open that hotel's rooms on that night.",
      ],
    },
    {
      title: "Map",
      body: [
        "Every hotel with a booking, coloured by how much room it has left on the night you pick, with your venues from Transport alongside. Pin a hotel that isn't on the map from its Transport stop, a Google Maps link, or a click on the map.",
      ],
    },
    {
      title: "Arrivals by hotel",
      body: [
        "Each hotel gets a private link to its own live list: who is arriving, their rooms, nights, meal preferences and room notes — never phone numbers or costs. It updates by itself as you assign rooms, and shows whether the hotel has opened the latest version.",
      ],
    },
  ],
  events: [
    {
      title: "Events and ceremonies",
      body: [
        "A parent event holds the ceremonies inside it. Venue, date, time, dress code and the guest note are exactly what each invited guest sees on their RSVP link — edit here and their page shows it on its next load.",
      ],
    },
    {
      title: "What guests can do",
      body: [
        "Switches on parts of the guest's own invitation page, such as the Travel & cab tab. Turning one off hides it from every guest at once — it deletes nothing, and it never stops you doing the same job by hand from the deck.",
      ],
    },
  ],
  invitation: [
    {
      title: "What it controls",
      body: [
        "The scroll that opens a guest's invitation, the couple's names and photo, the music, the gallery and the quiz. There is one invitation per wedding, and every guest's link shows the current version on its next load.",
      ],
    },
  ],
  messages: [
    {
      title: "Invite messages",
      body: [
        "What the Guests tab sends when you share someone's RSVP link on WhatsApp. Keep as many versions as you like — the active one is the one that goes out. Placeholders such as the guest's name and link are filled in per guest.",
      ],
    },
  ],
  guests: [
    {
      title: "Invitations",
      body: [
        "People, not rows — one invitation can stand for a whole family, and rooms and plates are sized from that number.",
        "Total invited: everyone on the list, whatever they've replied — the sum of every invitation's Invited count. Not sent: still draft; sending the link on WhatsApp is what ends that. Awaiting reply: the link has gone out and they haven't answered. Confirmed: seats set aside for the guests who said yes; where they replied with fewer people than were set aside, the smaller number is underneath, but rooms and plates are still sized from the larger one. Declined: said no, so their seats are free again.",
      ],
    },
    {
      title: "Accommodation",
      body: [
        "Counted out of the confirmed only. A bed held for someone who hasn't replied is a guess, so nothing counts them. Switch Beds / Rooms to read the same demand in people or in whole rooms; in rooms, each party is rounded up on its own because a party never shares with another party.",
        "Beds needed: confirmed guests who asked for a room, housed or not. Beds assigned: already in a room, through their party's slot on the Rooms tab or assigned to a booking on their own. Awaiting a room: confirmed, asked for a room, and still without one — the number the Rooms tab has to close. Stay not answered: confirmed and coming from out of station, but hasn't said whether they want a room. If the rest say yes: rooms already asked for by people who haven't replied yet.",
      ],
    },
    {
      title: "Plates",
      body: [
        "Out of the confirmed — the number the caterer asks for. Spelling is folded together, so \"Veg\" and \"vegetarian\" land in the same place. Other holds answers outside the four the RSVP page offers. Not said is a confirmed guest with no meal preference on their row; the caterer needs those settled.",
      ],
    },
    {
      title: "Filtering",
      body: [
        "Every number is a filter: click it to show only those guests in the table, click it again or Clear to show everyone. The ceremony chips at the top count only the guests invited to the ceremonies you pick.",
      ],
    },
    {
      title: "The table",
      body: [
        "Drag the edge of any column heading to make it wider or narrower — or focus the edge and use the arrow keys. Your widths are remembered in this browser. Actions → Reset column widths puts them back.",
        "Select rows (via Actions) to bulk-edit RSVP, accommodation, side, category, out-of-station or Party. Actions → Bulk upload takes a filled-in CSV and adds or updates the whole list in one go.",
      ],
    },
  ],
  vendors: [
    {
      title: "Vendors",
      body: [
        "Wedding hall, catering, photography and the rest — with what each costs and what's been paid. Every cost in the deck is tracked here. A room booking inherits its cost from the accommodation vendor it is linked to, so nothing is counted twice. A transport vendor with no total of its own is costed from its cars' hire costs on the Transport tab; enter a total on the vendor and that is used instead.",
        "The Money tiles at the top list what they count: click Total cost, Paid so far, Left to pay or No cost yet to narrow the vendors and the expenses below, and click it again (or Clear) for the whole list.",
        "Tick rows to bulk-edit category, platform, total cost or amount paid, or use Actions → Bulk upload to add and update the whole list from a CSV.",
      ],
    },
    {
      title: "Accommodation bookings",
      body: [
        "Each booking is a block of rooms at one hotel for a run of nights. Link it to its accommodation vendor to carry the vendor's cost and its “check status” link across.",
      ],
    },
    {
      title: "The tables",
      body: [
        "Drag the edge of any column heading to resize it, or focus the edge and use the arrow keys. Widths are remembered in this browser; Actions → Reset column widths puts them back.",
      ],
    },
  ],
  transport: [
    {
      title: "Guest booking",
      body: [
        "Guests book their own airport or station pickup from their invitation, as long as the Travel & cab tab is switched on under Events → What guests can do. With it off, everything on this board still works: rides already booked run as normal, and you can raise new ones by hand with Plan ride.",
      ],
    },
    {
      title: "Live",
      body: [
        "Drivers on duty is the roster's answer: a driver on the fleet but outside their hours cannot be sent a ride, so they are not counted. Needs attention is rides nobody was free for, and drivers asking to start or finish outside a geofence.",
        "On the map, gold rings are the geofences a trip can start or end inside. Green pins are drivers on a trip, red free and reporting, amber on the road outside their hours, grey a position that has gone quiet. A driver only appears once their phone has reported in.",
      ],
    },
    {
      title: "Rides and dispatch",
      body: [
        "Every ride — booked by a guest, or planned by you with Plan ride. Drivers are assigned automatically (the nearest one who's free for the ride's estimated time) unless one is picked, and re-checked as each trip comes within 90 minutes.",
      ],
    },
    {
      title: "Drivers, fleet and shifts",
      body: [
        "Each driver gets a personal link and a 4-digit PIN. Send them the link on WhatsApp and tell them the PIN separately — never in the same message.",
        "Link each hired vehicle to a Transport vendor; the vendor's total is what Overview counts. A driver with no hours set is treated as available around the clock — set hours for one and only those hours count. A day with no car on hire cannot be booked by a guest, whatever the roster says.",
      ],
    },
    {
      title: "Places",
      body: [
        "A trip can only start or end inside one of the pickup and drop-off circles, unless you approve an override. Airports and stations are seeded; add your hotels and venues with their coordinates.",
      ],
    },
    {
      title: "The tables",
      body: [
        "Rides, Drivers, Fleet, the Roster and Places each scroll inside their own box, with the header and the first column staying put. A row is at most two lines; hover a cell for the rest, such as a ride's full cancellation and decline history.",
        "Drag the edge of a column heading to resize it, or focus the edge and use the arrow keys. Widths are remembered in this browser, and the columns button beside each table's search puts them back.",
      ],
    },
  ],
  sharing: [
    {
      title: "Roles",
      body: [
        "Owner: one per event; everything, including renaming, deleting or handing the event over. Admin: changes any of the wedding data and manages who has access. Editor: adds and changes the wedding data — guests, rooms, vendors, transport. Viewer: sees everything and changes nothing.",
        "Everything in this event is shared with the people listed; your other events are not. Anyone can leave an event they were added to.",
      ],
    },
  ],
  profile: [
    {
      title: "Your account",
      body: [
        "Your display name is shown in the sidebar and anywhere the deck needs to name you. It is stored on your account, so it follows you across devices. Your picture comes from Gravatar.",
        "Setting a password adds email sign-in. Google sign-in and the emailed link keep working either way — an account can use all three.",
      ],
    },
  ],
  help: [
    {
      title: "This page",
      body: ["The same guides live at /help, which can be sent to a guest or a driver who has no account."],
    },
  ],
  catering: [
    {
      title: "Estimated plates",
      body: [
        "Worked out from the guest list every time, never stored: the confirmed people at the ceremony (its own head count where a family gave one), by the meal preference on their invitation. The same count as the plate tiles on Guests.",
        "Not decided: no preference, something other than veg, non-veg or jain, or nothing said. Fill guarantee from estimate counts them as veg. Kids aged 2 and under are never a plate, and an older child is already one of the adults, so kids' plates and staff meals are yours to enter.",
      ],
    },
    {
      title: "Guaranteed and served",
      body: [
        "Guaranteed is the number given to the caterer; the date it was entered is kept beside it. Served is what the caterer says went out, from their final count or bill, entered after the meal. The difference is served minus guaranteed, and reads green within 5% either way.",
      ],
    },
    {
      title: "Pricing",
      body: [
        "Only for those who see money. A rate for each meal type, one rate a plate (kids and staff at their own rate if given), or a package for a number of plates with every plate past it at an extra rate. The bill follows the rule you pick: guaranteed, served, or whichever is more.",
        "This is for comparing plates. The Money totals keep using the caterer vendor's own cost on Vendors, so nothing is counted twice.",
      ],
    },
  ],
  recap: [
    {
      title: "Live or saved",
      body: [
        "Until it's saved, the recap is worked out from the lists as they are now. Once an owner or admin saves it, everyone sees the saved figures, so tidying or deleting guests' details afterwards doesn't change it. It can be saved again at any time.",
      ],
    },
    {
      title: "What it counts",
      body: [
        "People, not invitations, as everywhere in the deck. Plates served against guaranteed are added up only over the meals where both were recorded. Money (committed and paid by category, the cost per confirmed person, and the catering bill) is shown, and saved, only for those who see money.",
      ],
    },
  ],
};
