// PrintablePaceSummary — the pace summary table for PrintableScorecard.
// Extracted to keep PrintableScorecard focused on layout.
import type { PrintableCalc } from "@/lib/printableScorecardCalc";

const BRAND_GREEN = "#4a7c3f";
const BRAND_TINT = "#e8f3e6";

function Row({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <tr>
      <td
        style={{
          padding: "6px 14px",
          border: `1px solid ${BRAND_TINT}`,
          fontWeight: 600,
        }}
      >
        {label}
      </td>
      <td
        style={{
          padding: "6px 14px",
          border: `1px solid ${BRAND_TINT}`,
          textAlign: "right",
          fontWeight: 700,
          color,
        }}
      >
        {value}
      </td>
    </tr>
  );
}

export function PrintablePaceSummary({
  calc,
  isPartTime,
}: {
  calc: PrintableCalc;
  isPartTime: boolean;
}) {
  const {
    avgFullYear,
    avgSinceRampUp,
    weeklyAppts,
    weeklyApptsSinceRampUp,
    requiredPace,
    paceNeeded,
    diffPerWeek,
    isBehind,
    isAhead,
    totalDiff,
    hasRampPeriod,
  } = calc;

  return (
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
            <Row label="Minimum / Week" value="8" color={BRAND_GREEN} />
            <Row label="Maximum / Week" value="16" color="#b91c1c" />
            <Row label="Your Average / Week" value={avgFullYear.toFixed(1)} />
          </>
        ) : (
          <>
            <Row
              label="Original Pace (Req / 48)"
              value={requiredPace.toFixed(1)}
            />
            <Row label="Visits per Week Needed" value={paceNeeded.toFixed(1)} />
            <Row
              label={
                isBehind
                  ? "Deficit per Week"
                  : isAhead
                    ? "Surplus per Week"
                    : "On Target"
              }
              value={Math.abs(diffPerWeek).toFixed(1)}
              color={isBehind ? "#b91c1c" : isAhead ? BRAND_GREEN : "#6b7a66"}
            />
            <Row
              label={
                isBehind
                  ? "Total Deficit (Year)"
                  : isAhead
                    ? "Total Surplus (Year)"
                    : "On Target"
              }
              value={Math.abs(totalDiff).toFixed(1)}
              color={isBehind ? "#b91c1c" : isAhead ? BRAND_GREEN : "#6b7a66"}
            />
          </>
        )}
        <Row
          label={`Weekly Visit Avg${hasRampPeriod ? " (Full Year)" : ""}`}
          value={avgFullYear.toFixed(1)}
        />
        <Row
          label={`Weekly Appointments${hasRampPeriod ? " (Full Year)" : ""}`}
          value={weeklyAppts.toFixed(1)}
        />
        {hasRampPeriod && (
          <>
            <Row
              label="Weekly Visit Avg (Since Ramp-up)"
              value={avgSinceRampUp.toFixed(1)}
            />
            <Row
              label="Weekly Appointments (Since Ramp-up)"
              value={weeklyApptsSinceRampUp.toFixed(1)}
            />
          </>
        )}
      </tbody>
    </table>
  );
}
