import { describe, expect, it } from "vitest";
import {
  ASSIGNABLE_ROLES,
  ROLE_HELP,
  ROLE_LABELS,
  canSeeArea,
  canSeeMoney,
  canWrite,
  canWriteTransport,
  describeAccessError,
  isViewOnly,
  tabsFor,
  type EventRole,
} from "./eventAccess";

const ALL: EventRole[] = ["owner", "admin", "editor", "coordinator", "guest_coordinator", "fleet_coordinator", "viewer"];

describe("area coordinators", () => {
  it("each sees only their own half of the deck", () => {
    expect(canSeeArea("guest_coordinator", "stay")).toBe(true);
    expect(canSeeArea("guest_coordinator", "transport")).toBe(false);
    expect(canSeeArea("fleet_coordinator", "transport")).toBe(true);
    expect(canSeeArea("fleet_coordinator", "stay")).toBe(false);
  });

  it("everyone else sees both halves, and nobody signed out sees either", () => {
    for (const r of ["owner", "admin", "editor", "coordinator", "viewer"] as EventRole[]) {
      expect(canSeeArea(r, "stay")).toBe(true);
      expect(canSeeArea(r, "transport")).toBe(true);
    }
    expect(canSeeArea(null, "stay")).toBe(false);
  });

  it("money is for the owner, admins and editors only (viewers too are kept out, 20261030)", () => {
    for (const r of ["owner", "admin", "editor"] as EventRole[]) expect(canSeeMoney(r)).toBe(true);
    for (const r of ["coordinator", "guest_coordinator", "fleet_coordinator", "viewer"] as EventRole[]) {
      expect(canSeeMoney(r)).toBe(false);
    }
    expect(canSeeMoney(null)).toBe(false);
  });

  it("get no general write access and see no money", () => {
    for (const r of ["guest_coordinator", "fleet_coordinator"] as EventRole[]) {
      expect(canWrite(r)).toBe(false);
      expect(canSeeMoney(r)).toBe(false);
    }
    expect(isViewOnly("guest_coordinator")).toBe(true);
  });

  it("a fleet coordinator runs transport, and nobody else new does", () => {
    expect(canWriteTransport("fleet_coordinator")).toBe(true);
    expect(isViewOnly("fleet_coordinator")).toBe(false);
    for (const r of ["owner", "admin", "editor"] as EventRole[]) expect(canWriteTransport(r)).toBe(true);
    for (const r of ["coordinator", "guest_coordinator", "viewer"] as EventRole[]) expect(canWriteTransport(r)).toBe(false);
    expect(canWriteTransport(null)).toBe(false);
  });

  it("are narrowed to their own tabs, and land on the first", () => {
    expect(tabsFor("guest_coordinator")?.[0]).toBe("guests");
    expect(tabsFor("guest_coordinator")).not.toContain("transport");
    expect(tabsFor("guest_coordinator")).not.toContain("vendors");
    expect(tabsFor("fleet_coordinator")?.[0]).toBe("transport");
    expect(tabsFor("fleet_coordinator")).not.toContain("rooms");
    expect(tabsFor("coordinator")).toBeNull();
    expect(tabsFor("owner")).toBeNull();
  });

  it("are offered when sharing, with a label and an explanation", () => {
    expect(ASSIGNABLE_ROLES).toContain("guest_coordinator");
    expect(ASSIGNABLE_ROLES).toContain("fleet_coordinator");
    expect(ASSIGNABLE_ROLES).not.toContain("owner");
    for (const r of ALL) {
      expect(ROLE_LABELS[r]).toBeTruthy();
      expect(ROLE_HELP[r]).toBeTruthy();
    }
  });

  it("are told they have view-only access when the database refuses them", () => {
    expect(describeAccessError("new row violates row-level security policy", "guest_coordinator")).toMatch(/view-only/);
    expect(describeAccessError("new row violates row-level security policy", "fleet_coordinator")).not.toMatch(/view-only/);
    expect(describeAccessError("new row violates row-level security policy", "editor")).not.toMatch(/view-only/);
  });
});
