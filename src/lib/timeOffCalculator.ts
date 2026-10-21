import { addDays, differenceInDays, format, parseISO } from "date-fns";

export interface TimeOffContext {
  clinician_name: string;
  hire_date: string; // YYYY-MM-DD
  today_date: string; // YYYY-MM-DD
  visits_completed: number;
  hours_worked_ytd: number;
  plawa_hours_used: number;
  employer_pto_days_used: number;
  weeks_remaining: number;
  weeks_off_already_planned: number;
  annual_visit_target: number;
  pace_needed: number; // from dashboard stats.visitsPerWeekNeeded — visits/week needed to hit target
  days_per_week_worked: number; // number of days the clinician works per week
  time_off_hours_taken: number; // total hours already taken off this year (computed from timeOffTaken entries)
  carryover_hours?: number; // PTO balance carried over from the previous fiscal year (full-timers only)
  pto_relief_hours?: number; // admin-granted relief hours added to available balance
  transition_curve_hours?: number; // transition-year curve hrs to relieve negative balances (clip at 0)
}

export interface TimeOffRequestInput {
  requested_hours: number; // total clinical-hour slots requested off (1 slot = 1 hr)
  request_reason?: string | null;
}

export interface TimeOffEvaluationResult {
  clinician_name: string;
  today_date: string;
  requested_days: number;
  requested_hours: number;

  // Blended balance components
  accrued_pto_hours: number;
  clinical_hours_ytd: number;
  required_pace: number;
  current_avg_pace: number;
  weeks_elapsed: number;
  weeks_remaining: number;
  weeks_remaining_after_planned: number;
  pace_impact_hours: number;
  time_off_hours_taken: number;
  hours_per_day_off: number;
  carryover_hours: number;
  pto_relief_hours: number;
  transition_curve_hours: number;
  available_balance: number;
  balance_after: number;

  // Decision
  decision:
    "APPROVED" | "PARTIALLY APPROVED" | "PENDING — MANAGER REVIEW" | "DENIED";
  approved_hours: number;
  denied_hours: number;
  manager_flag: boolean;
  approval_note: string | null;
  denial_reason: string | null;

  // Eligibility
  is_eligible: boolean;
  eligibility_date: string;

  // Pace snapshot
  pace_needed: number;
  visits_remaining: number;
  projected_total: number;
  surplus_or_shortfall: number;
  is_ahead_of_pace: boolean;

  // Formatted Output Text
  formatted_output: string;
}

export function evaluateTimeOffRequest(
  context: TimeOffContext,
  request: TimeOffRequestInput,
): TimeOffEvaluationResult {
  const requested_hours = Math.max(0, request.requested_hours);
  const requested_days = round1(requested_hours / 8); // legacy day count for display

  // Parse dates safely
  const hireDateObj = parseISO(context.hire_date);
  const todayDateObj = parseISO(context.today_date);
  const daysEmployed = differenceInDays(todayDateObj, hireDateObj);
  const eligibilityDateObj = addDays(hireDateObj, 90);
  const eligibility_date = format(eligibilityDateObj, "yyyy-MM-dd");
  const is_eligible = daysEmployed >= 90;
  // Step 1 — Clinical Hour Accrual
  const accrued_pto_hours = round1(context.hours_worked_ytd / 10);

  // Step 1b — Hours per day off = required_pace / days_per_week_worked
  // Each day off costs the clinician (required_pace / days_worked) hours of productivity.
  // Sum of all previously taken days' hours is passed in as time_off_hours_taken.
  const required_pace = round1(context.annual_visit_target / 48);
  const days_per_week =
    context.days_per_week_worked > 0 ? context.days_per_week_worked : 5;
  const hours_per_day_off = round1(required_pace / days_per_week);
  const time_off_hours_taken = context.time_off_hours_taken || 0;

  // Step 2 — Pace Needed Going Forward (from dashboard, not recalculated)
  const weeks_remaining_after_planned = Math.max(
    0,
    round1(context.weeks_remaining - context.weeks_off_already_planned),
  );
  const visits_remaining = Math.max(
    0,
    context.annual_visit_target - context.visits_completed,
  );
  const pace_needed = context.pace_needed || 0;

  // For display purposes — current avg pace (visits completed / weeks elapsed)
  const weeks_elapsed =
    context.weeks_remaining > 0
      ? Math.max(0, round1(48 - context.weeks_remaining))
      : 0;
  const current_avg_pace =
    weeks_elapsed > 0 ? round1(context.visits_completed / weeks_elapsed) : 0;

  // Step 3 — Pace Impact Using: (required pace − pace needed) × weeks left
  // Uses the dashboard's pace_needed directly — same number the clinician sees on their scorecard.
  const pace_impact_hours = round1(
    (required_pace - pace_needed) * weeks_remaining_after_planned,
  );

  // Step 4 — Blended Available Balance
  // Balance = carryover from prior year + accrued PTO + pace impact − time off taken + admin relief
  const carryover = context.carryover_hours || 0;
  const pto_relief = context.pto_relief_hours || 0;
  const curve = context.transition_curve_hours || 0;
  // Natural balance before any transition-year curve.
  let available_balance = round1(
    carryover +
      accrued_pto_hours +
      pace_impact_hours -
      time_off_hours_taken +
      pto_relief,
  );
  // Transition-year curve: when applied, reduce a negative natural balance by
  // the curve amount but never push it above 0 (clip at 0). A clinician with a
  // natural positive balance is unaffected (no surplus created from the curve).
  if (curve !== 0 && available_balance < 0) {
    available_balance = Math.max(0, round1(available_balance + curve));
  }
  available_balance = Math.max(-40, Math.min(120, available_balance));

  // Step 5 — Balance After Request
  const balance_after = round1(available_balance - requested_hours);

  // Pace snapshot (visits_remaining already calculated above)
  const projected_total = Math.round(
    current_avg_pace * (weeks_elapsed + weeks_remaining_after_planned),
  );
  const surplus_or_shortfall = Math.round(
    projected_total - context.annual_visit_target,
  );
  const is_ahead_of_pace = surplus_or_shortfall >= 0;

  // ── APPROVAL LOGIC ──

  // STEP 1 — ELIGIBILITY CHECK
  if (!is_eligible) {
    const result: TimeOffEvaluationResult = {
      clinician_name: context.clinician_name,
      today_date: context.today_date,
      requested_days,
      requested_hours,
      accrued_pto_hours,
      clinical_hours_ytd: context.hours_worked_ytd,
      required_pace,
      current_avg_pace,
      weeks_elapsed,
      weeks_remaining: context.weeks_remaining,
      weeks_remaining_after_planned,
      pace_impact_hours,
      time_off_hours_taken,
      hours_per_day_off,
      carryover_hours: carryover,
      pto_relief_hours: pto_relief,
      transition_curve_hours: curve,
      available_balance,
      balance_after,
      decision: "DENIED",
      approved_hours: 0,
      denied_hours: requested_hours,
      manager_flag: false,
      approval_note: null,
      denial_reason: `PTO is not available during the first 90 days of employment. Eligibility date: ${eligibility_date}.`,
      is_eligible,
      eligibility_date,
      pace_needed,
      visits_remaining,
      projected_total,
      surplus_or_shortfall,
      is_ahead_of_pace,
      formatted_output: "",
    };
    result.formatted_output = buildFormattedOutput(result);
    return result;
  }

  // STEP 2 — BALANCE CHECK
  let decision: TimeOffEvaluationResult["decision"] = "DENIED";
  let approved_hours = 0;
  let denied_hours = requested_hours;
  let manager_flag = false;
  let approval_note: string | null = null;
  let denial_reason: string | null = null;

  if (balance_after >= -40) {
    if (available_balance >= 0) {
      decision = "APPROVED";
      approved_hours = requested_hours;
      denied_hours = 0;
      approval_note = "Approved from available PTO balance.";
    } else {
      // available_balance < 0 AND balance_after >= -40
      decision = "APPROVED";
      approved_hours = requested_hours;
      denied_hours = 0;
      approval_note =
        "Approved under Zero-Balance Exception. Required pace is on track to support this time off.";
    }
  } else {
    // balance_after < -40
    const max_approvable_hours = Math.max(0, round1(available_balance + 40));
    if (max_approvable_hours > 0) {
      decision = "PARTIALLY APPROVED";
      approved_hours = max_approvable_hours;
      denied_hours = round1(requested_hours - max_approvable_hours);
      manager_flag = true;
      denial_reason = `The remaining ${denied_hours} hrs exceed the maximum borrowing limit of 40 hours. This portion requires manager approval as unpaid leave.`;
    } else {
      decision = "PENDING — MANAGER REVIEW";
      approved_hours = 0;
      denied_hours = requested_hours;
      manager_flag = true;
      denial_reason =
        "Available balance has reached the -40 hour borrowing floor. Additional time off requires manager approval as unpaid leave.";
    }
  }

  const result: TimeOffEvaluationResult = {
    clinician_name: context.clinician_name,
    today_date: context.today_date,
    requested_days,
    requested_hours,
    accrued_pto_hours,
    clinical_hours_ytd: context.hours_worked_ytd,
    required_pace,
    current_avg_pace,
    weeks_elapsed,
    weeks_remaining: context.weeks_remaining,
    weeks_remaining_after_planned,
    pace_impact_hours,
    time_off_hours_taken,
    hours_per_day_off,
    carryover_hours: carryover,
    pto_relief_hours: pto_relief,
    transition_curve_hours: curve,
    available_balance,
    balance_after,
    decision,
    approved_hours,
    denied_hours,
    manager_flag,
    approval_note,
    denial_reason,
    is_eligible,
    eligibility_date,
    pace_needed,
    visits_remaining,
    projected_total,
    surplus_or_shortfall,
    is_ahead_of_pace,
    formatted_output: "",
  };

  result.formatted_output = buildFormattedOutput(result);
  return result;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function buildFormattedOutput(r: TimeOffEvaluationResult): string {
  const paceImpactDesc =
    r.pace_impact_hours > 0
      ? "You are running ahead of pace — this adds to your available balance."
      : r.pace_impact_hours < 0
        ? "You are running behind pace — this reduces your available balance."
        : "You are exactly on pace.";

  const balanceDesc =
    r.available_balance < 0 && r.available_balance > -40
      ? `(${Math.abs(r.available_balance).toFixed(1)} hrs borrowed against future clinical work)`
      : r.available_balance === -40
        ? "Borrowing limit reached."
        : "";

  const weeksRequested = (r.requested_hours / 8).toFixed(1);

  let output = `TIME OFF REQUEST
Clinician: ${r.clinician_name}
Request Date: ${r.today_date}
Time Requested: ${r.requested_hours.toFixed(1)} hrs (${weeksRequested} days)

─────────────────────────────────────────
YOUR BLENDED PTO BALANCE
─────────────────────────────────────────
${
  r.carryover_hours !== 0
    ? `Carried over from ${new Date().getFullYear() - 1}: ${r.carryover_hours.toFixed(1)} hrs

`
    : ""
}Clinical hours accrued:      ${r.accrued_pto_hours.toFixed(1)} hrs
  (based on ${r.clinical_hours_ytd.toFixed(1)} clinical hours worked)

Pace projection:             ${r.pace_impact_hours.toFixed(1)} hrs
  (your required pace of ${r.required_pace.toFixed(1)} visits/week vs.
  your needed pace of ${r.pace_needed.toFixed(1)} visits/week,
  projected across ${r.weeks_remaining_after_planned.toFixed(1)} remaining weeks)
  ${paceImpactDesc}

Time off already taken:      -${r.time_off_hours_taken.toFixed(1)} hrs
  (based on ${r.time_off_hours_taken > 0 ? Math.round((r.time_off_hours_taken / r.hours_per_day_off) * 10) / 10 : 0} days off
  at ${r.hours_per_day_off.toFixed(1)} hrs/day = ${r.required_pace.toFixed(1)} visits/wk ÷ days worked/wk)

Available balance:           ${r.available_balance.toFixed(1)} hrs
  ${balanceDesc}

─────────────────────────────────────────
OVERALL DECISION: ${r.decision}
─────────────────────────────────────────
`;

  if (r.decision === "APPROVED") {
    output += `Hours approved:              ${r.approved_hours.toFixed(1)} hrs
Balance after approval:      ${r.balance_after.toFixed(1)} hrs
`;
    if (r.balance_after < 0) {
      output += `  (${Math.abs(r.balance_after).toFixed(1)} hrs borrowed against future clinical work)\n`;
    }
    output += `\nTo stay on track going forward, complete approximately
${r.required_pace.toFixed(1)} visits per week for the remaining
${r.weeks_remaining_after_planned.toFixed(1)} weeks.\n`;
  }

  if (r.decision === "PARTIALLY APPROVED") {
    const balanceAfterApproved = round1(r.available_balance - r.approved_hours);
    output += `Hours approved:              ${r.approved_hours.toFixed(1)} hrs
Hours pending manager:       ${r.denied_hours.toFixed(1)} hrs
Balance after approved portion: ${balanceAfterApproved.toFixed(1)} hrs

The remaining ${r.denied_hours.toFixed(1)} hrs exceed your borrowing limit.
Your manager has been notified to review this portion as unpaid leave.\n`;
  }

  if (r.decision === "PENDING — MANAGER REVIEW") {
    output += `Your available balance has reached its borrowing floor.
Additional time off requires manager approval as unpaid leave.
Your manager has been notified.\n`;
  }

  if (r.decision === "DENIED") {
    output += `${r.denial_reason || ""}\n`;
  }

  output += `
─────────────────────────────────────────
PACE SNAPSHOT
─────────────────────────────────────────
Your required pace:          ${r.required_pace.toFixed(1)} visits/week
Your needed pace:            ${r.pace_needed.toFixed(1)} visits/week
Weeks remaining:             ${r.weeks_remaining_after_planned.toFixed(1)} weeks
Visits still needed:         ${r.visits_remaining}
`;

  if (!r.is_ahead_of_pace) {
    const shortfall = Math.abs(r.surplus_or_shortfall);
    const visitsNeededPerWeek =
      r.weeks_remaining_after_planned > 0
        ? round1(r.visits_remaining / r.weeks_remaining_after_planned)
        : 0;
    output += `
At your current pace you are projected to finish the year at
${r.projected_total} visits — ${shortfall} short of your target.
To finish on track, aim for ${visitsNeededPerWeek} visits
per week going forward.\n`;
  } else {
    const surplus = r.surplus_or_shortfall;
    output += `
At your current pace you are projected to finish the year at
${r.projected_total} visits — ${surplus} above your target.\n`;
  }

  return output;
}
