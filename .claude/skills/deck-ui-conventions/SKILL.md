---
name: deck-ui-conventions
description: The UI rules specific to Wedding Command Deck — design tokens and dark mode, shared styles and components, the three surfaces, the 860px phone layout, loading/empty/error states, and copy tone. Use when building or reviewing any component, page or style in app/.
---

# Deck UI conventions

These rules are what keep the three surfaces feeling like one product. Read the matching README section (Theme and colour, On a phone, a tablet and a laptop, Notifications and sound) before changing an area.

## Colour and theme

- **Every colour is a token** from `app/globals.css`, for example `var(--color-primary)`, `var(--color-text-muted)` or `var(--gradient-hero)`. That includes SVG illustrations (`fill="var(--color-accent)"`). No hex or `rgb()` in `app/**/*.tsx`.
- **Adding a token** means defining it in `:root` and giving it a dark value in **both** dark blocks: the `@media (prefers-color-scheme: dark)` block guarded by `:root:not([data-theme="light"])`, and `:root[data-theme="dark"]`.
- **Text on a brand fill** uses `--color-on-primary` on `--gradient-primary`, never on flat `--color-primary`, which lightens too far in dark mode.
- **Colour is confined** to heroes, primary buttons, the active nav row and selected states. Cards, tables and forms stay flat. The invitation page is the exception: it is allowed atmosphere.
- **The deck has its own palette**, keyed on `:root:has(.deck-scope)`: neutral charcoal or paper surfaces, saffron gold as the one accent, maroon for the brand mark (`--color-brand`) and danger. Any new deck token needs a value in all three deck blocks as well. In the deck, `--color-on-primary` is *ink*, so never put it on anything but `--gradient-primary`. Text on a dark fill (the hero gradient, an avatar) is `--color-on-hero`.
- Button shape and secondary-button colours are tokens (`--radius-control`, `--ghost-bg/fg/border`). Change them in CSS, not in `lib/ui.ts`.
- The theme switch is `ThemeToggle`, and the no-flash script is `THEME_INIT_SCRIPT` in `lib/theme.ts`. Don't add a second one.

## Building blocks. Reuse, don't re-create.

| Need | Use |
|---|---|
| Card, input, button styles | `card`, `cardLead`, `input`, `btn`, `btnGhost`, `td`… from `lib/ui.ts` |
| Modal, labelled field, search, pager, section header | `app/components/ui.tsx` (`Modal`, `LabeledField`, `SearchInput`, `Pager` + `usePagedList`, `SectionHeader`) |
| Menu inside a table or scroll area | `DropdownMenu` from `ui.tsx`. It portals to `<body>` so `.scroll-x` can't clip it |
| Stat tiles | `StatBand` / `Tile`. A tile is an icon, a colour and a number, and every tile is a filter |
| A status | `className="status-pill"` with the tone's wash and colour inline (for example `paymentBg`/`paymentFg`). It draws its own dot unless it holds an icon |
| A count on a segmented choice | `className="count-badge"` (`count-badge--alert` when it is a call to act) inside a `.subtab-btn` |
| Jump to a tab, guest or vendor | `CommandPalette` (⌘K). Add new searchable things to `paletteItems()` in `app/page.tsx` |
| Loading / slow / offline / error / success | `Skeleton`, `TileSkeleton`, `TableSkeleton`, `SectionSkeleton`, `SlowHint`, `OfflineBanner`, `ErrorState`, `ErrorRow`, `useToasts` from `app/components/StateViews.tsx` |
| No search results | `NoMatches` |
| Prose that folds on a phone | `CollapsibleSection` (`<details>`: open on desktop, folded below 860px) |
| Remember a tab or filter across reloads | `useStickyState` from `lib/sticky.ts` |
| Online state | `useOnline` from `lib/useOnline.ts`. Gate writes on it |
| Icons | `lucide-react`, imported by name |
| Anything with `window` (Leaflet) | `next/dynamic` with `ssr: false`, like `LiveMap` |

## Layout

- **The shell has three shapes:** a labelled sidebar at 1280px and up (it can fold to the rail), the 76px icon rail from 641 to 1279px, and a top app bar plus a bottom tab bar with a More sheet at 640px and below. See "On a phone, a tablet and a laptop" in the README. The rail's insides follow a container query on its own width, so style rail mode under `@container rail (max-width: 120px)`, not a media query.
- **Content still folds at 860px** (`CollapsibleSection`, wide tables), and at 640px for the (i) folds and `.phone-only`. Smaller tweaks sit at 560 and 480px.
- Anything sticky inside the deck sits at `top: var(--sticky-offset)`, which clears the sticky top bar.
- Check every change at **375px** wide. No horizontal page scroll. Wide tables go in `.scroll-x`.
- Tap targets are at least 44px on phone surfaces, and larger on the driver console, which is used one-handed. Fields are 16px text on a coarse pointer (smaller makes iOS zoom in on focus). Don't override that with a smaller inline size.
- Sign out lives in Profile on a phone, not the top bar or the tab bar. Don't put it back.

## Motion

- Use existing keyframes and classes in `globals.css` (`fade-slide-down`, …) before adding new ones.
- Everything animated must stop or reduce under `@media (prefers-reduced-motion: reduce)`.
- For route or state transitions, see the `vercel-react-view-transitions` skill.

## Accessibility

- Use a real `<button>` for actions and `<a>` for navigation, and give every input a label (`LabeledField`).
- Keep focus visible. Modals trap focus and close on Escape (the existing `Modal` does this).
- Put status changes in `role="status"` / `aria-live="polite"`. Icons that carry meaning need a text label, and decorative ones get `aria-hidden`.
- Keep contrast at AA or better in **both** themes. Check `--color-text-faint` especially, and use it only for non-essential text.

## Data and state

- Totals come from `lib/guests.ts` (`computeGuestTotals`, `makeRoomPlacement`), and Overview logic comes from `lib/insights.ts`. Never recount in a component.
- Derive values during render and don't mirror props into state with effects.
- Permission-gate controls with `canWrite` / `canAdmin` / `isOwner` from `lib/eventAccess.ts`. Pass database refusals through `describeAccessError`.

## Copy

- Say what to do next, not only what happened. For example: "No guests yet — add one, or bulk upload a CSV."
- Use plain sentences and sentence case, with no exclamation marks in the deck.
- Guest-facing words follow the `invitation-voice` skill.

## Review checklist

- [ ] No raw colours in the diff: `git diff origin/main -- app | grep -nE '#[0-9a-fA-F]{3,8}\b|rgba?\('` (anything this finds outside `globals.css` needs a reason)
- [ ] Any new token has both dark values
- [ ] Looked at in light and dark themes, at desktop width and 375px
- [ ] Loading, empty, error and offline states handled
- [ ] Keyboard-only pass: Tab through it, Enter/Space activate, Escape closes
- [ ] Reduced motion respected
