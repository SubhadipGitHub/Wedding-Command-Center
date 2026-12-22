"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  BedDouble,
  Car,
  Check,
  ClipboardCopy,
  Users,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  MessageCircleQuestion,
  Share2,
} from "lucide-react";
import CollapsibleSection from "../CollapsibleSection";
import { PageShell, Section } from "../components/PageShell";
import { btn, btnGhost, card } from "../../lib/ui";
import { useOnline } from "../../lib/useOnline";

// Help, written from what this app actually does rather than from a template.
//
// Every question below is a failure somebody can really hit, and most of them
// are visible in the code: a cab-booking switch that is off, a driver link that
// has been reissued, view-only access, a migration that hasn't been applied.
// Those are the support requests this app will generate, so those are the ones
// answered here.
//
// One component, two homes: the public /help route and the Help tab inside the
// deck. Signed-in readers get the extra section about their own event and a
// diagnostic block worth pasting into a message; a guest or a driver sent this
// link sees the guides and the FAQ without any of that.

export type HelpContext = {
  /** Who is signed in, for the contact line and the diagnostics. */
  accountEmail?: string;
  eventName?: string | null;
  eventId?: string | null;
  role?: string | null;
};

type Faq = { q: string; a: React.ReactNode };

const GUIDES = [
  {
    icon: LayoutDashboard,
    title: "Running the deck",
    body:
      "Everything belongs to an event. Start at Overview, which answers one question — who still needs a bed and whether you have one for them. Guests is the list itself, Rooms is the map of what you've booked (with the Calendar beside it, laying the bookings out night by night), and Vendors holds the money and the contacts. Invitation is everything around the reply: the ceremonies under Events, the page guests open (the scroll, your names and photo, the music, a gallery and a quiz) and the WhatsApp message that carries each link. Anything you change there reaches every guest's invitation immediately, without re-sending a link. Your own account is behind your name at the foot of the sidebar, and Help sits just above it.",
  },
  {
    icon: Users,
    title: "Inviting people and collecting replies",
    body:
      "Add a guest, then send them their invitation from the row's menu — the link is personal to them and opens their own page, with no account and no password. What they reply comes straight back into the Guests tab: whether they're coming, how many, which ceremonies, their meal preference, and when they arrive if they need a room. A party is a group who share one room allocation; size the room against the party's headcount, not the number of invitations.",
  },
  {
    icon: BedDouble,
    title: "Rooms and who sleeps where",
    body:
      "A booking is a date range at a hotel with a number of rooms. Rooms shows those rooms as a map you can put parties into; its Timeline shows how many rooms are still free each night, and its Map shows where each hotel is. The beds view under Rooms › Calendar is the one to check before you book more: it compares beds wanted against beds held, night by night, so you can see which night is short rather than discovering it on the day.",
  },
  {
    icon: Mail,
    title: "What a guest sees",
    body:
      "Their invitation: a parchment scroll they tap to unroll (which also starts your music, if you've set one), your photo and names with a countdown, the ceremonies they're invited to in one frame they swipe through, a form to reply on, your gallery and quiz, their room once you've given them one, and — if cab booking is on — a way to ask for an airport or station pickup and then watch the car come. They can change their reply at any time using the same link. Nothing about anyone else's guests is on that page; the link only ever reaches their own row.",
  },
  {
    icon: Car,
    title: "What a driver sees",
    body:
      "Their own console, opened from a link you send and unlocked with a 4-digit PIN. It shows the trips assigned to them, lets them accept or decline, and reports their position while they're driving so the family's map stays live. It keeps working with no signal — the trip is recorded and catches up when the phone reconnects. Take a driver off duty and their link stops working until you put them back on; nothing needs reinstalling.",
  },
  {
    icon: Share2,
    title: "Sharing an event with family",
    body:
      "Invite someone by email under Sharing. An Editor can change guests, vendors, rooms and ceremonies but can't manage people; an Admin can do both; a Viewer sees everything and changes nothing. They get access to this event only — your other events stay yours. If they were invited before they had an account, they pick it up the first time they sign in with that address.",
  },
];

const FAQS: Faq[] = [
  {
    q: "A guest says their invitation link doesn't work.",
    a: (
      <>
        <p>
          Almost always the link was cut short when it was copied or forwarded — the part after{" "}
          <code>/rsvp/</code> is long and messaging apps sometimes break it across a line. Send it again
          from the guest&apos;s row menu, and ask them to tap it rather than retype it.
        </p>
        <p>
          If the page says the link isn&apos;t valid, that guest&apos;s token no longer matches. Re-send from
          their row; a fresh link is generated and the old one stops working.
        </p>
      </>
    ),
  },
  {
    q: "A guest replied, but I can't see it in the Guests tab.",
    a: (
      <p>
        Their reply is written the moment they press send, but this screen holds whatever it loaded when
        you opened it. Switch events and back, or reload. If it still isn&apos;t there, check you&apos;re
        looking at the right event — a guest belongs to one event, and two weddings in one account keep
        entirely separate lists.
      </p>
    ),
  },
  {
    q: "Guests can't book a cab.",
    a: (
      <p>
        Cab booking is a switch on the Transport tab, and it&apos;s off until you turn it on. Once it&apos;s
        on, a guest also needs somewhere to be picked up from — add at least one pickup point, and at
        least one driver on duty with a vehicle, or there is nothing for a request to be assigned to.
      </p>
    ),
  },
  {
    q: "We hired several identical cars and don't have the plates yet.",
    a: (
      <p>
        Add one car with its vendor, rate, extras and hours, then use the copy icon on its Fleet row to
        duplicate it. Copies get a <strong>TBA</strong> plate; fill each in when the vendor sends the
        numbers. A plate is only checked for clashes once it&apos;s filled in.
      </p>
    ),
  },
  {
    q: "How do I book an airport pickup for a guest myself?",
    a: (
      <p>
        <strong>Plan ride</strong> on the Rides tab, or tap an empty spot on the Timeline. Pick the guests,
        the time and, if you like, the driver — busy or off-duty drivers are marked. Add a return leg in the
        same go. Each guest gets a PIN on their invitation exactly as if they had booked it.
      </p>
    ),
  },
  {
    q: "How do I copy a ride, or get the rides and places into a spreadsheet?",
    a: (
      <p>
        To copy a ride, open its <strong>⋮</strong> menu on the Rides tab, or tap it on the Timeline, and
        choose <strong>Duplicate</strong>. The planner opens filled in; change the time or guests and save.
        To export, use <strong>Actions → Export rides (CSV)</strong> on the Rides tab, or{" "}
        <strong>Actions → Export places (CSV)</strong> on the Places tab. The rides file holds what the list
        is showing, with the filter and search applied, and has a separate date column so it sorts by day.
      </p>
    ),
  },
  {
    q: "A driver says their link stopped working.",
    a: (
      <p>
        Two reasons, and the driver&apos;s screen says which. <strong>&quot;You&apos;re off duty&quot;</strong>{" "}
        means they&apos;ve been taken off the roster — put them back on and the same link starts working
        again. <strong>&quot;This link no longer works&quot;</strong> means a new link has been issued
        since, so send them the current one. Neither needs anything reinstalled.
      </p>
    ),
  },
  {
    q: "It says I have view-only access.",
    a: (
      <p>
        You&apos;ve been added to this event as a Viewer, so everything is visible and nothing can be
        changed. An Owner or Admin can move you to Editor on the Sharing tab. If you were promoted just
        now and still can&apos;t edit, sign out and back in — your permissions are read when you sign in.
      </p>
    ),
  },
  {
    q: "I'm not getting alerts about new cab requests.",
    a: (
      <>
        <p>
          Alerts need three things: notifications allowed for this site in your browser, the deck
          installed to your home screen if you&apos;re on iPhone (Safari only sends notifications to
          installed sites), and the bell switched on in the deck itself.
        </p>
        <p>
          Alerts are per account <em>and</em> per event, so switching events switches which wedding you
          hear about. A shared laptop won&apos;t hand one family the other&apos;s.
        </p>
      </>
    ),
  },
  {
    q: "It says my password no longer meets the rules.",
    a: (
      <p>
        You&apos;re signed in and nothing is blocked — it&apos;s a nudge, not a refusal. The password
        rules were raised after your account was made. Set a new one under Profile whenever you get a
        moment.
      </p>
    ),
  },
  {
    q: "Something says a migration hasn't been applied.",
    a: (
      <p>
        That&apos;s for whoever set this up rather than for you: a feature exists in the app but its
        database change hasn&apos;t been run yet. The message names the file — it&apos;s in the{" "}
        <code>supabase/migrations/</code> folder of the project. Everything else keeps working meanwhile;
        only the one feature is missing.
      </p>
    ),
  },
  {
    q: "The page is stuck loading, or says it couldn't load.",
    a: (
      <p>
        Press Try again — most of the time it&apos;s a slow connection rather than anything wrong, and
        the second attempt lands. If a bar at the top says you&apos;re offline, you&apos;ll be able to
        read what&apos;s already on screen but not change it until you&apos;re back on the network. If it
        keeps failing while everything else on your phone works, tell us, and paste the details from the
        bottom of this page.
      </p>
    ),
  },
  {
    q: "How do I give the caterer a number, and record what was served?",
    a: (
      <p>
        On the Catering tab, plan a meal for the ceremony, then open Plate counts. Fill guarantee from
        estimate turns the confirmed RSVPs into veg, non-veg and jain plates (anyone who hasn&apos;t said
        counts as veg), plus any buffer you set; add kids&apos; plates and staff meals yourself, since the
        guest list doesn&apos;t have them. After the meal, enter what the caterer says was served, and the
        card shows the difference.
      </p>
    ),
  },
  {
    q: "Why save the recap?",
    a: (
      <p>
        Until it&apos;s saved, the Recap under Overview is worked out from the lists as they are, so
        deleting guests after the wedding would change it. An owner or admin can save it once the
        wedding&apos;s over; from then on everyone sees those figures, whatever happens to the lists.
      </p>
    ),
  },
  {
    q: "Can I delete a guest's details after the wedding?",
    a: (
      <p>
        Yes — deleting a guest removes their row and their invitation link stops working. Save the Recap
        under Overview first if you want the wedding&apos;s figures kept. What the app holds and how long
        it holds it is set out in the <Link href="/privacy">Privacy Policy</Link>.
      </p>
    ),
  },
];

/** A block worth pasting into a message: what we'd otherwise have to ask for. */
function Diagnostics({ ctx, online }: { ctx: HelpContext; online: boolean }) {
  const [copied, setCopied] = useState(false);

  const lines = [
    `Event: ${ctx.eventName || "—"}${ctx.eventId ? ` (${ctx.eventId})` : ""}`,
    `Role: ${ctx.role || "—"}`,
    `Signed in as: ${ctx.accountEmail || "—"}`,
    `Network: ${online ? "online" : "offline"}`,
    `Page: ${typeof window !== "undefined" ? window.location.pathname : "—"}`,
    `Browser: ${typeof navigator !== "undefined" ? navigator.userAgent : "—"}`,
    `When: ${new Date().toISOString()}`,
  ].join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked, or an insecure origin. The text is on screen anyway —
      // that is why it is rendered rather than only copied.
      setCopied(false);
    }
  }

  return (
    <div style={{ ...card, background: "var(--color-surface-alt)" }}>
      <p style={{ margin: "0 0 10px", fontSize: 13 }}>
        Paste this with your message. It saves a round of questions, and there is nothing in it beyond
        what is already on this screen.
      </p>
      <pre
        style={{
          margin: "0 0 12px",
          padding: "10px 12px",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-sm)",
          fontSize: 11.5,
          lineHeight: 1.6,
          overflowX: "auto",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          color: "var(--color-text-muted)",
        }}
      >
        {lines}
      </pre>
      <button type="button" className="btn-anim" style={{ ...btnGhost, fontSize: 13 }} onClick={copy}>
        {copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
        {copied ? "Copied" : "Copy details"}
      </button>
    </div>
  );
}

export default function HelpContent({ ctx, bare }: { ctx?: HelpContext; bare?: boolean }) {
  const online = useOnline();
  const signedIn = !!ctx?.accountEmail;

  return (
    <PageShell
      bare={bare}
      title="Help"
      subtitle="How the deck, a guest's invitation and a driver's console fit together — and what to do when one of them doesn't behave."
    >
      <Section title="Guides">
        <div style={{ display: "grid", gap: 12 }}>
          {GUIDES.map((g) => {
            const Icon = g.icon;
            return (
              <div key={g.title} style={card}>
                <h3
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontFamily: "var(--font-heading)",
                    fontSize: 16,
                    margin: "0 0 7px",
                  }}
                >
                  <Icon size={17} />
                  {g.title}
                </h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>{g.body}</p>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Questions we get">
        <div style={{ display: "grid", gap: 8 }}>
          {FAQS.map((f) => (
            <CollapsibleSection
              key={f.q}
              title={f.q}
              icon={MessageCircleQuestion}
              // Closed on every screen: a wall of open answers is not a FAQ, it
              // is an essay, and the questions are what the reader scans.
              defaultOpen={false}
            >
              <div style={{ fontSize: 14, lineHeight: 1.65 }}>{f.a}</div>
            </CollapsibleSection>
          ))}
        </div>
      </Section>

      <Section title="Still stuck">
        {signedIn ? (
          <>
            <p>
              Whoever set up <strong>{ctx?.eventName || "this event"}</strong> is the person to ask
              first — they can change permissions, re-send links and turn features on. For anything that
              looks like the app misbehaving rather than a setting, send the details below.
            </p>
            <div style={{ marginBottom: 16 }}>
              <a
                href={`mailto:?subject=${encodeURIComponent(
                  `Wedding Command Deck — help with ${ctx?.eventName || "my event"}`
                )}`}
                className="btn-anim"
                style={{ ...btn, textDecoration: "none" }}
              >
                <Mail size={14} /> Write a message
              </a>
            </div>
            <Diagnostics ctx={ctx || {}} online={online} />
          </>
        ) : (
          <>
            <p>
              If you were sent a link to an invitation or a driver console and it isn&apos;t working, the
              family running the wedding is the right people to ask — they can re-send it or fix it in a
              moment. They&apos;ll know you by name; we won&apos;t.
            </p>
            <p style={{ marginBottom: 0 }}>
              Signed in to the deck?{" "}
              <Link href="/">Open it</Link> and the Help tab there has your event&apos;s details attached.
            </p>
          </>
        )}
      </Section>

      <Section title="The small print">
        <p style={{ marginBottom: 0 }}>
          <Link href="/privacy">Privacy Policy</Link> — what this app holds about guests and drivers,
          and for how long. <Link href="/terms">Terms of Service</Link> — the rules for using it.
        </p>
      </Section>

      {!bare && (
        <p style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--color-text-faint)", marginTop: 34 }}>
          <LifeBuoy size={14} /> This page is public, so it can be sent to a guest or a driver as it is.
        </p>
      )}
    </PageShell>
  );
}
