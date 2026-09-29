import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { FileText } from "lucide-react";
import type { ImportedDocument } from "@/lib/calculations";
import { parseISODate } from "./reportViewerUtils";

interface ReportViewerDialogProps {
  doc: ImportedDocument | null;
  onClose: () => void;
  onEditSync: (doc: ImportedDocument) => void;
}

const normalize = (n: string) =>
  n
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function ReportViewerDialog({
  doc,
  onClose,
  onEditSync,
}: ReportViewerDialogProps) {
  return (
    <Dialog open={doc !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-muted-foreground" />
            {doc?.filename}
          </DialogTitle>
          {doc?.reportStartDate && doc?.reportEndDate && (
            <p className="text-sm text-muted-foreground">
              Report period:{" "}
              {parseISODate(doc.reportStartDate).toLocaleDateString()} –{" "}
              {parseISODate(doc.reportEndDate).toLocaleDateString()}
            </p>
          )}
        </DialogHeader>
        {doc && (
          <div className="flex-1 overflow-hidden flex flex-col pt-2">
            <p className="text-sm text-muted-foreground mb-3">
              Showed appointments per clinician — verify the counts below are
              correct.
            </p>
            <div className="border rounded-lg overflow-hidden flex-1 overflow-y-auto">
              <Table>
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead>Clinician</TableHead>
                    <TableHead className="text-right w-24">Show</TableHead>
                    <TableHead className="text-right w-24">No Show</TableHead>
                    <TableHead className="text-right w-24">Cancel</TableHead>
                    <TableHead className="text-right w-24">L-Cancel</TableHead>
                    <TableHead className="text-right w-24">C-Cancel</TableHead>
                    <TableHead className="text-right w-24">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(() => {
                    const grouped = new Map<
                      string,
                      {
                        clinicianName: string;
                        show: number;
                        noShow: number;
                        cancel: number;
                        lCancel: number;
                        cCancel: number;
                      }
                    >();
                    for (const row of doc.data) {
                      const key = normalize(row.clinicianName || "");
                      let g = grouped.get(key);
                      if (!g) {
                        g = {
                          clinicianName: row.clinicianName,
                          show: 0,
                          noShow: 0,
                          cancel: 0,
                          lCancel: 0,
                          cCancel: 0,
                        };
                        grouped.set(key, g);
                      }
                      g.show += row.show || 0;
                      g.noShow += row.noShow || 0;
                      g.cancel += row.cancel || 0;
                      g.lCancel += row.lCancel || 0;
                      g.cCancel += row.cCancel || 0;
                    }
                    const rows = Array.from(grouped.values()).sort((a, b) =>
                      a.clinicianName.localeCompare(b.clinicianName),
                    );
                    const totals = rows.reduce(
                      (acc, r) => ({
                        show: acc.show + r.show,
                        noShow: acc.noShow + r.noShow,
                        cancel: acc.cancel + r.cancel,
                        lCancel: acc.lCancel + r.lCancel,
                        cCancel: acc.cCancel + r.cCancel,
                      }),
                      { show: 0, noShow: 0, cancel: 0, lCancel: 0, cCancel: 0 },
                    );
                    return (
                      <>
                        {rows.map((r, i) => {
                          const total =
                            r.show +
                            r.noShow +
                            r.cancel +
                            r.lCancel +
                            r.cCancel;
                          return (
                            <TableRow key={i}>
                              <TableCell className="font-medium">
                                {r.clinicianName}
                              </TableCell>
                              <TableCell className="text-right font-semibold text-primary">
                                {r.show}
                              </TableCell>
                              <TableCell className="text-right">
                                {r.noShow}
                              </TableCell>
                              <TableCell className="text-right">
                                {r.cancel}
                              </TableCell>
                              <TableCell className="text-right">
                                {r.lCancel}
                              </TableCell>
                              <TableCell className="text-right">
                                {r.cCancel}
                              </TableCell>
                              <TableCell className="text-right text-muted-foreground">
                                {total}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                        <TableRow className="border-t-2 border-foreground/20 bg-muted/40 font-bold">
                          <TableCell>TOTAL</TableCell>
                          <TableCell className="text-right text-primary">
                            {totals.show}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.noShow}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.cancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.lCancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.cCancel}
                          </TableCell>
                          <TableCell className="text-right">
                            {totals.show +
                              totals.noShow +
                              totals.cancel +
                              totals.lCancel +
                              totals.cCancel}
                          </TableCell>
                        </TableRow>
                      </>
                    );
                  })()}
                </TableBody>
              </Table>
            </div>
            <DialogFooter className="mt-4 shrink-0 gap-2">
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button
                onClick={() => {
                  onEditSync(doc);
                  onClose();
                }}
              >
                Edit & Sync
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
