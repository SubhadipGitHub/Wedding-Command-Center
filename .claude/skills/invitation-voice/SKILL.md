---
name: invitation-voice
description: Voice, tone and channel rules for everything a wedding guest reads — the RSVP invitation page, WhatsApp invite templates, link-preview cards, reminders, the quiz and gallery captions — plus showcase copy about the app. Use when drafting or reviewing any guest-facing or public-facing wording in Wedding Command Deck.
argument-hint: [what you are writing — e.g. "invite template", "tagline", "reminder", "case study"]
---

# Invitation voice

## Who is reading

The readers are guests aged about 8 to 85. Many read English as a second language. Most will read on a phone, opening a link a relative forwarded on WhatsApp. Some will ask a grandchild to read it to them. The invitation comes from **the family**, not from an app.

## Tone

- **Warm, then clear.** Open with the welcome and the blessing, then say plainly what you need from them and by when.
- **Personal.** Use `{{name}}` early. Address the guest as "you" and write for the family as "we".
- **Respectful across generations.** Avoid slang and irony, and keep emoji to one or two in a WhatsApp message and none on the page.
- **Say it once.** Give one call to action per message.
- **Culturally grounded.** Use the ceremony names exactly as the event's `timeline_events` rows spell them (the app's art already recognises Haldi, Mehendi, Sangeet, Biye, Bou Bhaat and Reception). Use terms like Ashirbad (the blessing) and Lagna (the auspicious timing) naturally, and gloss them only when the reader may not know them.
- **Never pressure.** Declining is a normal answer. "Let us know either way" works; "Don't miss out!" does not.

## Channels and their limits

| Channel | Where it lives | Limits and rules |
|---|---|---|
| WhatsApp invite template | `message_templates.body`, managed in Profile → Invite messages | Placeholders `{{name}}`, `{{rsvp_link}}`, `{{video}}`. A line that is only `{{video}}` disappears when there is no video. Keep it to 60–90 words. Put the link on its own line so WhatsApp builds a preview card. Use `*bold*` sparingly. |
| Link preview card | `generateMetadata` in `app/rsvp/[token]/page.tsx` | Title reads "`<couple names> — you're invited`", ≤ 60 characters. Description is date line · tagline, ≤ 110 characters, and must make sense cut off at 65. The image is the hero photo, so it needs a 1.91:1-safe crop. |
| Invitation hero | `events.couple_names`, `invite_date_line`, `invite_tagline` | Names as the couple want them. Date line such as "10–13 December 2026 · Kolkata". Tagline ≤ 12 words. |
| RSVP form, scroll gate, quiz, gallery | `app/rsvp/[token]/*.tsx` | Buttons are verbs ("Send my reply", "I'll be there"). Errors say what to do. Quiz questions are light and never embarrass anyone. |
| Reminder / nudge (drafted for the family to send) | not stored | Two or three sentences. Acknowledge they're busy, give the deadline and the link. Never send more than two reminders. |

## Placeholders and data

- Never hard-code a guest's name, headcount or room. Use the placeholders or fields.
- Write so the message still reads well when optional parts are empty, such as no video or no tagline.
- Don't promise anything the app doesn't do (for example "you'll get a confirmation email" — there is no email).

## Showcase copy (portfolio, LinkedIn, demo)

- Lead with the real problem, not the tech stack.
- Every claim must be checkable in the README or code. Good ones:
  - Guests reply with no account, through a personal link that can only ever see their own row.
  - Rooms are counted per night.
  - Cabs are auto-dispatched, with live driver tracking.
  - Push alerts need no tracking.
  - Access is event-scoped and enforced in Postgres.
- No real guest names, numbers, photos or RSVP counts. Use clearly labelled sample data.
- Credit the couple's partner and family where the work was shared, and don't overclaim AI. Say what Claude Code helped with, accurately, if it comes up.

## Before handing a draft back

- [ ] Read it aloud at the pace of someone's grandmother
- [ ] Placeholders spelled exactly `{{name}}` / `{{rsvp_link}}` / `{{video}}`
- [ ] One call to action, with any deadline stated
- [ ] Fits the channel's length limits
- [ ] Nothing that needs a feature the app lacks
- [ ] Say where each piece goes (table and field, or file and line)
