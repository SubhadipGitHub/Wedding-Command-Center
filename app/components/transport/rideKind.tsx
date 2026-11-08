// One icon and one colour per kind of planned ride, shared by the ride list,
// the planner and the timeline so a pickup looks the same everywhere.

import { ArrowLeftRight, PlaneLanding, PlaneTakeoff } from "lucide-react";
import type { AuthorizedLocation, RideKind } from "../../../lib/transport";

export const RIDE_KIND_ICON: Record<RideKind, typeof PlaneLanding> = {
  PICKUP: PlaneLanding,
  DROP: PlaneTakeoff,
  TRANSFER: ArrowLeftRight,
};

export const RIDE_KIND_TONE: Record<RideKind, { bg: string; fg: string }> = {
  PICKUP: { bg: "var(--color-info-bg)", fg: "var(--color-info-fg)" },
  DROP: { bg: "var(--color-success-bg)", fg: "var(--color-success-fg)" },
  TRANSFER: { bg: "var(--color-surface-alt)", fg: "var(--color-text-muted)" },
};

const TERMINALS = new Set(["AIRPORT", "STATION", "BUS_STAND"]);

/** Arriving from a terminal is a pickup, leaving for one a drop, anything
    else a transfer — the guess the planner starts from. */
export function guessRideKind(from?: AuthorizedLocation, to?: AuthorizedLocation): RideKind {
  if (from && TERMINALS.has(from.type)) return "PICKUP";
  if (to && TERMINALS.has(to.type)) return "DROP";
  return "TRANSFER";
}

export const RETURN_KIND: Record<RideKind, RideKind> = { PICKUP: "DROP", DROP: "PICKUP", TRANSFER: "TRANSFER" };
