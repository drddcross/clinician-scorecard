import { describe, it, expect } from "vitest";
import {
  getClinicianStats,
  getEffectiveRequirement,
  getProrationStartDate,
  getProbationStartDate,
  getProratedRequirement,
  getRampUpEndDate,
  getTotalEarned,
  getTotalEarnedSinceProration,
  getEarnedDuringRampUp,
  getVisitsRemaining,
  getWorkingDaysRemaining,
  getWeeksRemaining,
  getPaceAndStatus,
  getWeeklySlots,
  getSlotsRemaining,
  shortVisitEquivalent,
  defaultSettings,
  type ClinicianProfile,
  type GlobalSettings,
  type MonthlyVisitLog,
} from "@/lib/calculations";
import {
  computePaceProjection,
  getProjectedStatus,
} from "@/lib/paceProjection";
import {
  getPtoWeeksRemaining,
  getPaceWeeksRemaining,
  getPaceWeeksThroughDec31,
} from "@/lib/ptoWeeks";
import {
  evaluateTimeOffRequest,
  type TimeOffContext,
} from "@/lib/timeOffCalculator";
import {
  computeYearEndCarryover,
  getEffectiveSettings,
  DEFAULT_PTO_ACCRUAL_RATE,
  DEFAULT_BORROWING_FLOOR,
  DEFAULT_BORROWING_CAP,
} from "@/lib/yearSettings";
import { entryTimeOffHours, type TimeOffDateEntry } from "@/lib/timeOffTypes";
import { avgVisitsPerWeek, weeklyAppointmentsAvg } from "@/lib/avgVisits";

// ── Synthetic fixtures ──────────────────────────────────────────────────────
const baseSettings: GlobalSettings = { ...defaultSettings };

function mkProfile(over: Partial<ClinicianProfile> = {}): ClinicianProfile {
  return {
    id: "test-1",
    name: "Test Clinician",
    email: "test@cactscounseling.com",
    hireDate: new Date("2010-01-01"),
    employmentType: "Full-Time",
    workingDays: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: false,
    },
    exemptHours: 0,
    adjustmentNote: null,
    isActive: true,
    isAdmin: false,
    ...over,
  };
}

function log(
  month: number,
  year: number,
  show: number,
  clinicianId = "test-1",
): MonthlyVisitLog {
  return {
    id: `log-${month}-${year}`,
    clinicianId,
    clinicianName: "Test Clinician",
    month,
    year,
    show,
    noShow: 0,
    cancel: 0,
    lCancel: 0,
    cCancel: 0,
  };
}

// ⬇⬇ Capture table — every assertion writes here so we can build the report.
const results: string[] = [];
function record(label: string, value: unknown) {
  results.push(`${label}: ${JSON.stringify(value)}`);
}

describe("calculation-harness", () => {
  it("captures all outputs", () => {
    // ===== HOC / Visit calculations =====
    const ftEstablished = mkProfile({
      hireDate: new Date("2010-01-01"),
      employmentType: "Full-Time",
    });
    record(
      "effectiveReq FT standard",
      getEffectiveRequirement(ftEstablished, baseSettings),
    );
    record(
      "effectiveReq FT exempt5",
      getEffectiveRequirement(mkProfile({ exemptHours: 5 }), baseSettings),
    );
    record(
      "effectiveReq PT",
      getEffectiveRequirement(
        mkProfile({ employmentType: "Part-Time" }),
        baseSettings,
      ),
    );

    record(
      "totalEarned fullFY",
      getTotalEarned([log(0, 2026, 100), log(5, 2026, 80)], ftEstablished),
    );
    record(
      "earnedSinceProration established",
      getTotalEarnedSinceProration(
        [log(0, 2026, 100), log(5, 2026, 80)],
        ftEstablished,
        new Date("2026-07-01"),
      ),
    );

    // ===== Proration =====
    record(
      "prorationStart established",
      getProrationStartDate(ftEstablished, new Date("2026-06-15"))
        .toISOString()
        .slice(0, 10),
    );
    const newHire = mkProfile({ hireDate: new Date("2026-02-09") });
    record(
      "prorationStart newHire Feb9",
      getProrationStartDate(newHire, new Date("2026-06-15"))
        .toISOString()
        .slice(0, 10),
    );
    record(
      "probationStart newHire Feb9",
      getProbationStartDate(newHire.hireDate).toISOString().slice(0, 10),
    );
    record(
      "rampUpEnd established",
      getRampUpEndDate(ftEstablished, new Date("2026-06-15"))
        .toISOString()
        .slice(0, 10),
    );
    record(
      "rampUpEnd newHire",
      getRampUpEndDate(newHire, new Date("2026-06-15"))
        .toISOString()
        .slice(0, 10),
    );
    record(
      "proratedReq established",
      getProratedRequirement(
        ftEstablished,
        new Date("2026-06-15"),
        baseSettings,
      ),
    );
    record(
      "proratedReq newHire",
      getProratedRequirement(newHire, new Date("2026-06-15"), baseSettings),
    );

    // ===== Weeks / Pace projection =====
    const asOf1 = new Date("2026-06-30");
    record(
      "weeksRemaining (asOf Jun30)",
      getWeeksRemaining(new Date("2026-07-01"), ftEstablished, asOf1),
    );
    record(
      "ptoWeeksRemaining (asOf Jun30)",
      getPtoWeeksRemaining(new Date("2026-07-01"), ftEstablished, asOf1),
    );
    record(
      "paceWeeksRemaining (asOf Jun30)",
      getPaceWeeksRemaining(new Date("2026-07-01"), ftEstablished, asOf1),
    );
    record(
      "paceWeeksThroughDec31 (asOf Jun30)",
      getPaceWeeksThroughDec31(new Date("2026-07-01"), ftEstablished, asOf1),
    );
    record(
      "paceWeeksRemaining boundary Nov30",
      getPaceWeeksRemaining(
        new Date("2026-12-01"),
        ftEstablished,
        new Date("2026-11-30"),
      ),
    );
    record(
      "paceWeeksThroughDec31 boundary Dec1",
      getPaceWeeksThroughDec31(
        new Date("2026-12-01"),
        ftEstablished,
        new Date("2026-12-01"),
      ),
    );

    const proj = computePaceProjection(
      mkProfile({ id: "c1" }),
      [log(0, 2026, 620, "c1")],
      new Date("2026-07-01"),
      baseSettings,
      asOf1,
    );
    record("paceProjection established", proj);
    record(
      "projectedStatus FT behind",
      getProjectedStatus(
        mkProfile({ id: "c1" }),
        [log(0, 2026, 620, "c1")],
        new Date("2026-07-01"),
        baseSettings,
        asOf1,
        "On Pace",
      ),
    );
    record(
      "projectedStatus FT on-pace",
      getProjectedStatus(
        mkProfile({ id: "c1" }),
        [log(0, 2026, 900, "c1")],
        new Date("2026-07-01"),
        baseSettings,
        asOf1,
        "On Pace",
      ),
    );
    record(
      "projectedStatus PT passthrough",
      getProjectedStatus(
        mkProfile({ id: "c1", employmentType: "Part-Time" }),
        [log(0, 2026, 50, "c1")],
        new Date("2026-07-01"),
        baseSettings,
        asOf1,
        "On Pace",
      ),
    );

    // ===== PTO accrual + time-off evaluation =====
    const ctx: TimeOffContext = {
      clinician_name: "Test",
      hire_date: "2025-01-01",
      today_date: "2026-06-15",
      visits_completed: 500,
      hours_worked_ytd: 5000,
      plawa_hours_used: 0,
      employer_pto_days_used: 0,
      weeks_remaining: 28.7,
      weeks_off_already_planned: 0,
      annual_visit_target: 1014,
      pace_needed: 18,
      days_per_week_worked: 5,
      time_off_hours_taken: 0,
    };
    record(
      "eval APPROVED normal",
      evaluateTimeOffRequest(ctx, { requested_hours: 8 }),
    );

    // Zero-balance exception: available_balance in (-40,0), balance_after >= -40
    const zbEval = evaluateTimeOffRequest(
      {
        ...ctx,
        hours_worked_ytd: 100,
        time_off_hours_taken: 0,
        pace_needed: 21.6,
      },
      { requested_hours: 8 },
    );
    record("eval zero-balance", {
      decision: zbEval.decision,
      available_balance: zbEval.available_balance,
      balance_after: zbEval.balance_after,
      approval_note: zbEval.approval_note,
    });

    // Partial approval: available_balance ~ -34, request 50 → balance_after < -40
    const paCtx: TimeOffContext = {
      ...ctx,
      hours_worked_ytd: 0,
      time_off_hours_taken: 0,
      pace_needed: 22.3,
    };
    const paEval = evaluateTimeOffRequest(paCtx, { requested_hours: 50 });
    record("eval partial", {
      decision: paEval.decision,
      available_balance: paEval.available_balance,
      balance_after: paEval.balance_after,
      approved: paEval.approved_hours,
      denied: paEval.denied_hours,
      manager_flag: paEval.manager_flag,
    });

    // Pending manager review: at the borrowing floor
    const floorCtx: TimeOffContext = {
      ...ctx,
      hours_worked_ytd: 0,
      time_off_hours_taken: 200,
      pace_needed: 25,
    };
    const floorEval = evaluateTimeOffRequest(floorCtx, { requested_hours: 8 });
    record("eval pending-manager", {
      decision: floorEval.decision,
      available_balance: floorEval.available_balance,
      balance_after: floorEval.balance_after,
    });

    // 90-day denial
    record(
      "eval 90-day denied",
      evaluateTimeOffRequest(
        { ...ctx, hire_date: "2026-05-01", today_date: "2026-06-15" },
        { requested_hours: 8 },
      ).decision,
    );

    // Transition curve clip-at-0
    record(
      "eval transition-curve",
      evaluateTimeOffRequest(
        {
          ...ctx,
          hours_worked_ytd: 0,
          time_off_hours_taken: 100,
          pace_needed: 25,
          transition_curve_hours: 30,
        },
        { requested_hours: 8 },
      ).available_balance,
    );

    // Borrowing limits
    record(
      "borrowing floor/cap clamp",
      evaluateTimeOffRequest(
        {
          ...ctx,
          hours_worked_ytd: 0,
          time_off_hours_taken: 500,
          pace_needed: 25,
          transition_curve_hours: 0,
        },
        { requested_hours: 8 },
      ).available_balance,
    );

    // ===== Carryover =====
    record(
      "carryover 2026 (no carryover)",
      computeYearEndCarryover(
        ftEstablished,
        [log(0, 2025, 1000)],
        baseSettings,
        2026,
      ),
    );
    record(
      "carryover 2027 (full-timer)",
      computeYearEndCarryover(
        ftEstablished,
        [log(0, 2026, 1000)],
        baseSettings,
        2027,
      ),
    );
    record(
      "carryover 2027 (part-timer = 0)",
      computeYearEndCarryover(
        mkProfile({ employmentType: "Part-Time" }),
        [log(0, 2026, 500)],
        baseSettings,
        2027,
      ),
    );

    // ===== Short visits =====
    record("shortVisit 30min", shortVisitEquivalent("30 minutes"));
    record("shortVisit 45min", shortVisitEquivalent("45 minutes"));
    record(
      "entryTimeOffHours slots",
      entryTimeOffHours(
        {
          date: "2026-06-15",
          type: "full",
          source: "PLAWA",
          slots: 4,
        } as TimeOffDateEntry,
        8,
      ),
    );
    record(
      "entryTimeOffHours full legacy",
      entryTimeOffHours(
        {
          date: "2026-06-15",
          type: "full",
          source: "PLAWA",
        } as TimeOffDateEntry,
        8,
      ),
    );
    record(
      "entryTimeOffHours half legacy",
      entryTimeOffHours(
        {
          date: "2026-06-15",
          type: "half",
          source: "PLAWA",
        } as TimeOffDateEntry,
        8,
      ),
    );

    // ===== avgVisits =====
    record(
      "avgVisitsPerWeek",
      avgVisitsPerWeek(
        [log(0, 2026, 100), log(1, 2026, 120)],
        new Date("2026-01-01"),
        new Date("2026-03-01"),
      ),
    );
    record(
      "weeklyAppointmentsAvg",
      weeklyAppointmentsAvg(
        [log(0, 2026, 100, "c1")],
        new Date("2026-01-01"),
        new Date("2026-03-01"),
      ),
    );

    // ===== Working days / slots =====
    record(
      "workingDaysRemaining (asOf Jun30)",
      getWorkingDaysRemaining(
        new Date("2026-07-01"),
        ftEstablished,
        baseSettings,
        asOf1,
      ),
    );
    record("weeklySlots default", getWeeklySlots(ftEstablished));
    record(
      "slotsRemaining (asOf Jun30)",
      getSlotsRemaining(new Date("2026-07-01"), ftEstablished, baseSettings),
    );

    // ===== getClinicianStats aggregate =====
    const stats = getClinicianStats(
      ftEstablished,
      [log(0, 2026, 500)],
      new Date("2026-07-01"),
      baseSettings,
      asOf1,
    );
    record("clinicianStats aggregate", stats);

    // ===== Legacy vs projected status divergence =====
    record("legacy status behind", stats.status);

    expect(true).toBe(true);
  });

  it("prints captured results", () => {
    console.log("\n===== CAPTURED CALCULATION RESULTS =====\n");
    console.log(results.join("\n"));
    console.log("\n===== END =====\n");
    expect(results.length).toBeGreaterThan(10);
  });
});
