// PtoBalancePage — independent page showing the blended PTO balance cards.
import { useClinicianData } from "@/hooks/useClinicianData";
import { useUser } from "@/lib/userContext";
import { BalanceBanner } from "@/components/BalanceBanner";
import { PtoReliefEditor } from "@/components/PtoReliefEditor";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default function PtoBalancePage() {
  const {
    profile,
    stats,
    loading,
    timeOffContext,
    previewResult,
    balancePercent,
    isPartTime,
    effectiveRole,
    ptoReliefMap,
    setPtoRelief,
  } = useClinicianData();
  const { role } = useUser();
  const isAdmin = role === "Admin";

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!profile || !stats || !timeOffContext || !previewResult) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        No clinician profile found.
      </div>
    );
  }

  if (isPartTime) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">PTO Balance</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Part-time clinicians are paid per visit and don't accrue PTO.
          </p>
        </div>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Part-time clinicians don't have a PTO balance. Time off is handled
              as unpaid leave and submitted through the Time-Off Requests page.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">PTO Balance</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Your blended PTO balance — carryover, accrued hours, pace impact, and
          time off taken.
        </p>
      </div>

      <BalanceBanner
        previewResult={previewResult}
        context={timeOffContext}
        timeOffTakenCount={(profile.timeOffTaken || []).length}
        balancePercent={balancePercent}
      />

      {isAdmin && (
        <PtoReliefEditor
          clinicianId={profile.id}
          clinicianName={profile.name}
          reliefMap={ptoReliefMap}
          onSaveRelief={setPtoRelief}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>How Your Balance Is Calculated</CardTitle>
          <CardDescription>
            Your available PTO is a blend of what you've earned and where your
            pace stands.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>
            <strong className="text-foreground">Clinical hours accrued:</strong>{" "}
            1 hour of PTO for every 10 clinical hours worked.
          </p>
          <p>
            <strong className="text-foreground">Pace impact:</strong> (required
            pace − pace needed) × weeks left. Being ahead adds to your balance;
            being behind reduces it.
          </p>
          <p>
            <strong className="text-foreground">Time off taken:</strong>{" "}
            subtracted based on your required pace per working day.
          </p>
          <p>
            <strong className="text-foreground">PTO relief:</strong> hours an
            admin grants to offset a negative balance, added directly to your
            available balance.
          </p>
          <p>
            <strong className="text-foreground">Available balance:</strong>{" "}
            carryover + relief + accrued + pace impact − time off taken, floored
            at −40 hrs and capped at 120 hrs.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
