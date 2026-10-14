// PrintableScorecard — a clean, professional, CACTS-branded layout that is
// ONLY visible when printing / saving as PDF. Replaces the screenshot-like
// default print output with a structured document.
import { format } from "date-fns";
import type {
  ClinicianProfile,
  MonthlyVisitLog,
  GlobalSettings,
} from "@/lib/calculations";
import { getProrationStartDate } from "@/lib/calculations";
import { avgVisitsPerWeek } from "@/lib/avgVisits";

interface PrintableScorecardProps {
  profile: ClinicianProfile;
  stats: ReturnType<typeof import("@/lib/calculations").getClinicianStats>;
  isPartTime: boolean;
  clinicianLogs: MonthlyVisitLog[];
  fyBounds: { name: string; startDate: Date; endDate: Date };
  reportEndDate: Date | null;
  currentDate: Date;
  progressPercentage: number;
  carryover?: number;
  availableBalance?: number | null;
  timeOffHoursTaken?: number;
}

// CACTS brand greens (match favicon + design tokens)
const BRAND_GREEN = "#4a7c3f"; // deep green for headers/accents
const BRAND_LIGHT = "#a3d69c"; // logo background green
const BRAND_TINT = "#e8f3e6"; // light tint for section backgrounds

function CactsLogo() {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      style={{ flexShrink: 0 }}
    >
      <rect width="100" height="100" rx="20" fill={BRAND_LIGHT} />
      <text
        x="50%"
        y="50%"
        dominantBaseline="middle"
        textAnchor="middle"
        fontFamily="Georgia, serif"
        fontSize="60"
        fill="white"
        fontWeight="bold"
      >
        C
      </text>
    </svg>
  );
}

function MetricCell({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <td
      style={{
        padding: "10px 14px",
        border: `1px solid ${BRAND_TINT}`,
        verticalAlign: "top",
        width: "25%",
        backgroundColor: accent ? BRAND_TINT : "#fff",
      }}
    >
      <div
        style={{
          fontSize: "10px",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: "#6b7a66",
          fontWeight: 600,
          marginBottom: "4px",
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: "22px",
          fontWeight: 700,
          color: BRAND_GREEN,
          lineHeight: 1.1,
        }}
      >
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: "10px", color: "#6b7a66", marginTop: "2px" }}>
          {sub}
        </div>
      )}
    </td>
  );
}

export function PrintableScorecard({
  profile,
  stats,
  isPartTime,
  clinicianLogs,
  fyBounds,
  reportEndDate,
  currentDate,
  progressPercentage,
  carryover = 0,
  availableBalance = null,
  timeOffHoursTaken = 0,
}: PrintableScorecardProps) {
  const asOfDate = (() => {
    let d: Date;
    if (reportEndDate && !isNaN(reportEndDate.getTime())) {
      d = new Date(reportEndDate);
    } else {
      d = new Date(currentDate.getFullYear(), currentDate.getMonth(), 0);
    }
    const now = new Date();
    if (d.getTime() > now.getTime()) d = new Date(now);
    return d;
  })();

  const rampUpStart = getProrationStartDate(profile, currentDate);
  const hasRampPeriod = rampUpStart.getTime() > fyBounds.startDate.getTime();
  const avgFullYear = avgVisitsPerWeek(clinicianLogs, fyBounds.startDate);
  const avgSinceRampUp = avgVisitsPerWeek(clinicianLogs, rampUpStart);

  const requiredPace = (stats.effectiveReq || 0) / 48;
  const paceNeeded = stats.visitsPerWeekNeeded || 0;
  const diffPerWeek = paceNeeded - requiredPace;
  const isBehind = diffPerWeek > 0;
  const isAhead = diffPerWeek < 0;
  const totalDiff = diffPerWeek * (stats.weeksRemaining || 0);

  const statusLabel = (() => {
    const s = stats.status;
    if (isPartTime && s === "Onboarding") return "On Pace";
    return s;
  })();

  const statusColor: Record<string, string> = {
    "On Pace": "#4a7c3f",
    "Off-Pace": "#b45309",
    Behind: "#b91c1c",
    "Requirement Met": "#1d4ed8",
    Onboarding: "#6b7a66",
    Inactive: "#6b7a66",
  };

  return (
    <div
      className="printable-scorecard"
      style={{
        fontFamily: "Georgia, 'Times New Roman', serif",
        color: "#1f2e1b",
        background: "#fff",
        padding: "0",
        maxWidth: "100%",
      }}
    >
      {/* ── Branded header band ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "14px",
          borderBottom: `3px solid ${BRAND_GREEN}`,
          paddingBottom: "14px",
          marginBottom: "16px",
        }}
      >
        <CactsLogo />
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontSize: "20px",
              fontWeight: 700,
              color: BRAND_GREEN,
              letterSpacing: "0.02em",
            }}
          >
            CACTS Counseling
          </div>
          <div
            style={{
              fontSize: "13px",
              color: "#6b7a66",
              marginTop: "2px",
            }}
          >
            Clinician Performance Scorecard
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "10px", color: "#6b7a66" }}>
            Report Generated
          </div>
          <div style={{ fontSize: "13px", fontWeight: 600, color: "#1f2e1b" }}>
            {format(currentDate, "MMMM d, yyyy")}
          </div>
        </div>
      </div>

      {/* ── Clinician info ── */}
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          marginBottom: "18px",
          fontSize: "12px",
        }}
      >
        <tbody>
          <tr>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: BRAND_GREEN,
                width: "120px",
              }}
            >
              Clinician
            </td>
            <td style={{ padding: "6px 0", fontWeight: 600 }}>
              {profile.name}
            </td>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: BRAND_GREEN,
                width: "120px",
              }}
            >
              Hire Date
            </td>
            <td style={{ padding: "6px 0" }}>
              {profile.hireDate && !isNaN(profile.hireDate.getTime())
                ? format(profile.hireDate, "MMMM d, yyyy")
                : "N/A"}
            </td>
          </tr>
          <tr>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: BRAND_GREEN,
              }}
            >
              Employment
            </td>
            <td style={{ padding: "6px 0" }}>{profile.employmentType}</td>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: BRAND_GREEN,
              }}
            >
              Fiscal Year
            </td>
            <td style={{ padding: "6px 0" }}>{fyBounds.name}</td>
          </tr>
          <tr>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: BRAND_GREEN,
              }}
            >
              As Of
            </td>
            <td style={{ padding: "6px 0" }}>
              {format(asOfDate, "MMMM d, yyyy")}
            </td>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: BRAND_GREEN,
              }}
            >
              Status
            </td>
            <td
              style={{
                padding: "6px 0",
                fontWeight: 700,
                color: statusColor[statusLabel] || "#1f2e1b",
              }}
            >
              {statusLabel}
              {stats.onboardingEndDate &&
              !isNaN(stats.onboardingEndDate.getTime()) &&
              stats.status === "Onboarding"
                ? ` (until ${format(stats.onboardingEndDate, "MMM d, yyyy")})`
                : ""}
            </td>
          </tr>
        </tbody>
      </table>

      {/* ── Progress ── */}
      <div style={{ marginBottom: "18px" }}>
        <div
          style={{
            fontSize: "11px",
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            color: BRAND_GREEN,
            fontWeight: 700,
            marginBottom: "8px",
          }}
        >
          {isPartTime ? "Weekly Pace" : "Annual Progress"}
        </div>
        {isPartTime ? (
          <div style={{ fontSize: "13px" }}>
            <strong>{(stats.totalEarnedFullFY ?? 0).toFixed(0)}</strong> total
            visits this fiscal year — target zone: 8 (min) to 16 (max) visits
            per week.
          </div>
        ) : (
          <>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "11px",
                marginBottom: "4px",
              }}
            >
              <span>
                {stats.totalEarned} earned / {stats.proratedReq} required
              </span>
              <span style={{ fontWeight: 700 }}>{progressPercentage}%</span>
            </div>
            <div
              style={{
                height: "14px",
                background: BRAND_TINT,
                borderRadius: "7px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${progressPercentage}%`,
                  background: BRAND_GREEN,
                  borderRadius: "7px",
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* ── Key metrics table ── */}
      <div
        style={{
          fontSize: "11px",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: BRAND_GREEN,
          fontWeight: 700,
          marginBottom: "8px",
        }}
      >
        Key Metrics
      </div>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          marginBottom: "18px",
        }}
      >
        <tbody>
          <tr>
            {isPartTime ? (
              <>
                <MetricCell
                  label="Total Visits (FY)"
                  value={(stats.totalEarnedFullFY ?? 0).toFixed(0)}
                  sub="All visits this fiscal year"
                />
                <MetricCell
                  label="Weekly Avg"
                  value={avgFullYear.toFixed(1)}
                  sub="visits / week"
                />
                <MetricCell
                  label="Min / Week"
                  value="8"
                  sub="Required minimum"
                  accent
                />
                <MetricCell
                  label="Max / Week"
                  value="16"
                  sub="Allowed maximum"
                />
              </>
            ) : (
              <>
                <MetricCell
                  label="Earned in Ramp-up"
                  value={String(stats.earnedDuringRampUp ?? 0)}
                  sub="Before ramp-up ended"
                />
                <MetricCell
                  label="Earned After Ramp-up"
                  value={String(stats.earnedAfterRampUp ?? 0)}
                  sub="Measured for scorecard"
                  accent
                />
                <MetricCell
                  label="Total Earned (FY)"
                  value={String(stats.totalEarnedFullFY ?? 0)}
                  sub="Bonus eligible"
                />
                <MetricCell
                  label="Visits Remaining"
                  value={String(
                    stats.status === "Requirement Met"
                      ? 0
                      : stats.visitsRemaining,
                  )}
                  sub="To hit prorated goal"
                />
              </>
            )}
          </tr>
          <tr>
            <MetricCell
              label="Weeks Remaining"
              value={(stats.weeksRemaining || 0).toFixed(1)}
              sub={`As of ${format(asOfDate, "MMM d")}`}
            />
            <MetricCell
              label="Working Days Left"
              value={String(stats.workingDaysRemaining ?? 0)}
              sub="Through Dec 31"
            />
            <MetricCell
              label="Requirement"
              value={String(stats.effectiveReq ?? 0)}
              sub={
                profile.exemptHours > 0
                  ? `incl. ${profile.exemptHours} hrs/wk release`
                  : "Annual visits"
              }
              accent
            />
            <MetricCell
              label="Prorated Req."
              value={String(stats.proratedReq ?? 0)}
              sub="Adjusted for ramp-up"
            />
          </tr>
        </tbody>
      </table>

      {/* ── Status & pace summary ── */}
      <div
        style={{
          fontSize: "11px",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: BRAND_GREEN,
          fontWeight: 700,
          marginBottom: "8px",
        }}
      >
        {isPartTime ? "Weekly Pace Summary" : "Pace Summary"}
      </div>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          marginBottom: "18px",
          fontSize: "12px",
        }}
      >
        <tbody>
          {isPartTime ? (
            <>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Minimum / Week
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                    color: BRAND_GREEN,
                  }}
                >
                  8
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Maximum / Week
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                    color: "#b91c1c",
                  }}
                >
                  16
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Your Average / Week
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                  }}
                >
                  {avgFullYear.toFixed(1)}
                </td>
              </tr>
            </>
          ) : (
            <>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Original Pace (Req / 48)
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                  }}
                >
                  {requiredPace.toFixed(1)}
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Visits per Week Needed
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                  }}
                >
                  {paceNeeded.toFixed(1)}
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  {isBehind
                    ? "Deficit per Week"
                    : isAhead
                      ? "Surplus per Week"
                      : "On Target"}
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                    color: isBehind
                      ? "#b91c1c"
                      : isAhead
                        ? BRAND_GREEN
                        : "#6b7a66",
                  }}
                >
                  {Math.abs(diffPerWeek).toFixed(1)}
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  {isBehind
                    ? "Total Deficit (Year)"
                    : isAhead
                      ? "Total Surplus (Year)"
                      : "On Target"}
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                    color: isBehind
                      ? "#b91c1c"
                      : isAhead
                        ? BRAND_GREEN
                        : "#6b7a66",
                  }}
                >
                  {Math.abs(totalDiff).toFixed(1)}
                </td>
              </tr>
            </>
          )}
          <tr>
            <td
              style={{
                padding: "6px 14px",
                border: `1px solid ${BRAND_TINT}`,
                fontWeight: 600,
              }}
            >
              Weekly Visit Avg{hasRampPeriod ? " (Full Year)" : ""}
            </td>
            <td
              style={{
                padding: "6px 14px",
                border: `1px solid ${BRAND_TINT}`,
                textAlign: "right",
                fontWeight: 700,
              }}
            >
              {avgFullYear.toFixed(1)}
            </td>
          </tr>
          {hasRampPeriod && (
            <tr>
              <td
                style={{
                  padding: "6px 14px",
                  border: `1px solid ${BRAND_TINT}`,
                  fontWeight: 600,
                }}
              >
                Weekly Visit Avg (Since Ramp-up)
              </td>
              <td
                style={{
                  padding: "6px 14px",
                  border: `1px solid ${BRAND_TINT}`,
                  textAlign: "right",
                  fontWeight: 700,
                }}
              >
                {avgSinceRampUp.toFixed(1)}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {/* ── PTO balance (full-time only, if available) ── */}
      {!isPartTime && availableBalance != null && (
        <>
          <div
            style={{
              fontSize: "11px",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              color: BRAND_GREEN,
              fontWeight: 700,
              marginBottom: "8px",
            }}
          >
            PTO Balance
          </div>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              marginBottom: "18px",
              fontSize: "12px",
            }}
          >
            <tbody>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Carried Over
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                  }}
                >
                  {carryover.toFixed(1)} hrs
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 600,
                  }}
                >
                  Time Off Taken
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                  }}
                >
                  {timeOffHoursTaken.toFixed(1)} hrs
                </td>
              </tr>
              <tr>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    fontWeight: 700,
                    backgroundColor: BRAND_TINT,
                  }}
                >
                  Available Balance
                </td>
                <td
                  style={{
                    padding: "6px 14px",
                    border: `1px solid ${BRAND_TINT}`,
                    textAlign: "right",
                    fontWeight: 700,
                    backgroundColor: BRAND_TINT,
                    color: BRAND_GREEN,
                    fontSize: "14px",
                  }}
                >
                  {availableBalance.toFixed(1)} hrs
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* ── Footer ── */}
      <div
        style={{
          borderTop: `1px solid ${BRAND_TINT}`,
          paddingTop: "10px",
          marginTop: "8px",
          fontSize: "9px",
          color: "#9aa893",
          textAlign: "center",
        }}
      >
        CACTS Counseling · Clinician Performance Scorecard · {fyBounds.name} ·
        Confidential — for internal use only
      </div>
    </div>
  );
}
