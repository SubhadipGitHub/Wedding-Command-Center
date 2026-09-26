import type { Metadata } from "next";
import React from "react";
import Link from "next/link";
import { PageShell, ReviewNotice, Section } from "../components/PageShell";

// Written from the schema and the code, not from a template.
//
// Everything below is checkable against this repository: the columns named are
// columns that exist, the retention described is the retention the migrations
// actually implement, and the third parties listed are the hosts this app's
// pages really contact. Where the honest answer is "nothing deletes this
// automatically", it says that rather than describing a policy nobody wrote.
//
// What it is NOT is legal advice, and it has not been through a lawyer — see
// the notice at the top of the page, which is there for the reader and not as
// a formality. Keep `UPDATED` in step with any change that alters what is
// collected, who it reaches, or how long it is kept.

const UPDATED = "2026-09-14";

export const metadata: Metadata = {
  title: "Privacy Policy — Wedding Command Deck",
  description: "What this app holds about guests, drivers and organisers, where it lives, and how long it is kept.",
};

export default function PrivacyPage() {
  return (
    <PageShell
      title="Privacy Policy"
      subtitle="What this app holds about you, where it lives, who can reach it, and how long it stays."
      updated={UPDATED}
    >
      <ReviewNotice>
        <strong>Draft — not yet reviewed by a lawyer.</strong> Everything here is an accurate description
        of what the software does, written from its database schema and source code. Whether it is
        sufficient under the law that applies to you is a separate question, and one this page cannot
        answer. Have it reviewed before you rely on it.
      </ReviewNotice>

      <Section title="Who this is about">
        <p>
          Wedding Command Deck is a private planning tool run by a family for their own wedding. It is
          not a public service and there is no company behind it. &quot;We&quot; below means the family
          running the event you were invited to, or whose deck you are signed in to — they decide what
          is collected and they are who to ask about it.
        </p>
        <p>
          Three kinds of people appear in it: <strong>organisers</strong>, who sign in with an account;{" "}
          <strong>guests</strong>, who open a personal invitation link and never make an account; and{" "}
          <strong>drivers</strong>, who open a console link and unlock it with a PIN.
        </p>
      </Section>

      <Section title="What is collected, and why">
        <p>
          <strong>Guests.</strong> Your name, and a phone number or email so the family can reach you.
          When you reply to your invitation, whatever you tell us: whether you are coming, how many
          people, which ceremonies, your meal preference, a message if you leave one, and — if you need
          a room — the dates you arrive and leave. The family also records which side of the family you
          are on and whether you are travelling in, so rooms and seats can be planned. All of it exists
          to work out how many beds, how many plates and how many seats are needed.
        </p>
        <p>
          <strong>Drivers.</strong> Your name, your phone number, the vehicle you are driving, and a
          photograph if you take one — that last so a guest waiting at an airport knows the person
          walking up to them. Your PIN is never stored: only a hash of it, which cannot be turned back
          into the PIN. While you are signed in and driving, the app records{" "}
          <strong>your location</strong>: your latest position, heading and speed, and the trail of
          points along a trip you are on. That is what puts your car on the family&apos;s map and lets a
          guest watch it approach. It is recorded only while you are signed in to the console.
        </p>
        <p>
          <strong>Organisers.</strong> The email address you sign in with, a display name if you set
          one, and your password — hashed by our authentication provider, never visible to us. If you
          sign in with Google we receive your email address from Google, not your Google password.
        </p>
        <p>
          <strong>Everyone who turns on alerts.</strong> A push subscription from your browser: an
          address the push service will deliver to, plus two keys used to encrypt messages to your
          device. These identify a browser, not a person, and cannot be used to read anything.
        </p>
        <p>
          There is no analytics, no advertising, no tracking pixel and no profiling. Nothing here is
          sold, and nothing is used for anything except running this wedding.
        </p>
      </Section>

      <Section title="Where it lives, and who can reach it">
        <p>
          Everything is held in a Postgres database hosted by <strong>Supabase</strong>. Each event&apos;s
          data is fenced off in the database itself: an organiser&apos;s account can only reach the
          events they have been added to, and that is enforced by the database rather than by the app,
          so it holds however the data is asked for.
        </p>
        <p>
          <strong>Your invitation link is the key to your own row and nothing else.</strong> It carries
          a long unguessable token, and the only things it can read are your own details, the ceremonies
          you are invited to, your room, and your cabs. It cannot reach another guest, and it cannot
          reach the guest list. The same is true of a driver&apos;s link, which additionally needs the
          PIN. Because the link is the key, anyone holding it can see and change your reply — which is
          why the page asks you not to forward it.
        </p>
        <p>
          A driver&apos;s sign-in lasts <strong>18 hours</strong> and then expires; the console asks for
          the PIN again.
        </p>
      </Section>

      <Section title="Who else sees anything">
        <p>These are the only other parties involved, and what each one receives:</p>
        <ul>
          <li>
            <strong>Supabase</strong> — hosts the database and handles sign-in. All of the data above
            sits on their infrastructure.
          </li>
          <li>
            <strong>Google</strong> — only if an organiser chooses to sign in with Google, and only
            their email address. Guests and drivers never touch this.
          </li>
          <li>
            <strong>Gravatar (Automattic)</strong> — the deck draws profile pictures from Gravatar. To
            do that a browser sends Gravatar a one-way hash of the account&apos;s email address, along
            with that browser&apos;s IP address. It applies to signed-in organisers only. Guests,
            vendors and hotels are shown as initials drawn in the browser, and nothing about them is
            sent to Gravatar.
          </li>
          <li>
            <strong>OpenStreetMap</strong> — the live map draws its tiles from OpenStreetMap&apos;s
            servers, which see the viewer&apos;s IP address and roughly which area the map is showing.
          </li>
          <li>
            <strong>The hotel you are staying at</strong> — if the family gives you a room, that hotel&apos;s
            front desk gets a private link to its own guest list: your name, how many are in your party,
            your room, your nights, your meal preference, and any room note the family adds. Never your
            phone number, your travel plans, or anything about guests staying elsewhere. The family can
            replace a hotel&apos;s link at any time, and the old one stops working.
          </li>
          <li>
            <strong>Your browser&apos;s push service</strong> — Apple, Google or Mozilla, depending on
            the browser. If you turn on alerts, the text of a notification passes through them,
            encrypted, on the way to your device.
          </li>
        </ul>
        <p>
          Nobody is given this data for their own purposes. It is not sold, not shared with advertisers,
          and not used to build a profile of anyone.
        </p>
      </Section>

      <Section title="How long it is kept">
        <p>
          Guest and driver details, replies, rides and recorded locations are kept{" "}
          <strong>until they are deleted</strong>. Nothing expires on a timer, with one exception: a
          driver&apos;s sign-in session, which expires after 18 hours.
        </p>
        <p>
          Deleting a guest removes their details and their invitation link stops working. Deleting a
          driver removes their details, their photograph and their recorded locations. Deleting the
          event removes everything belonging to it — guests, drivers, rides, location history,
          notification subscriptions, the lot.
        </p>
        <p>
          <strong>Location history is the part worth deciding about.</strong> The trail of points along
          each trip stays until the ride or the event is deleted. If you are running this app, delete
          the event once the wedding is over and the planning is done: it is the single action that
          clears everything, and there is no reason to keep a record of where the cars went.
        </p>
      </Section>

      <Section title="What you can ask for">
        <p>
          Ask the family running the event. They can show you everything held about you, correct
          anything wrong, and delete you entirely. There is no form and no waiting: it is their own
          database and the change is immediate. If you are a guest, the fastest route is to reply to
          the message your invitation came in.
        </p>
        <p>
          Drivers: you can ask for your location history to be deleted separately from the rest of your
          details, and for your photograph to be removed.
        </p>
        <p>
          Depending on where you live you may have further rights — to a copy of your data, to object
          to how it is used, or to complain to a data-protection authority. This page does not attempt
          to summarise those; ask the family, who can act on any of them directly.
        </p>
      </Section>

      <Section title="Children">
        <p>
          Children are counted as part of a family&apos;s invitation — a headcount and, at most, a meal
          preference. The app does not ask a child to sign in, does not give a child their own link, and
          holds no contact details for one.
        </p>
      </Section>

      <Section title="Changes to this page">
        <p>
          If what is collected changes, this page changes with it and the date at the top moves. There
          is no mailing list to notify, so the date is how you tell.
        </p>
      </Section>

      <Section title="Related">
        <p style={{ marginBottom: 0 }}>
          <Link href="/terms">Terms of Service</Link> · <Link href="/help">Help</Link>
        </p>
      </Section>
    </PageShell>
  );
}
