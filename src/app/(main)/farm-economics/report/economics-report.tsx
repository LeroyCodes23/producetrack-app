import { KeyPerformanceTable, OrchardPerformanceTable, StatusSummaryTable } from './components';
import type { EconomicsReport } from './model';

export default function EconomicsReportView({ report }: { report: EconomicsReport }) {
  return (
    <div className="space-y-4">
      <KeyPerformanceTable data={report.keyPerformanceOverview} />
      <StatusSummaryTable rows={report.statusSummary} />
      <OrchardPerformanceTable rows={report.orchardPerformance} />
    </div>
  );
}
