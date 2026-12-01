import type { ColumnDef } from './config';
import { formatDecimal, formatInteger, formatPercent } from './format';
import { CELL, ROW, cellAlignment, ColumnHeaders, StatusText, TableCard } from './components';
import type { OrchardProductionRow, ProductionIndicatorsReport, SeasonProductionRow } from './production-model';

const dec = (v: unknown) => formatDecimal(v as number);
const pct = (v: unknown) => formatPercent(v as number);
const int = (v: unknown) => formatInteger(v as number);

const sharedColumns = {
  totalHa: { key: 'totalHa', header: 'Total Ha', format: dec },
  currentTonPerHa: { key: 'currentTonPerHa', header: 'Current ton/Ha', format: dec },
  targetTonPerHa: { key: 'targetTonPerHa', header: 'Target ton/Ha', format: dec },
  percentOfTarget: { key: 'percentOfTarget', header: '% of Target', format: pct },
  currentTons: { key: 'currentTons', header: 'Current Tons', format: dec },
  targetTons: { key: 'targetTons', header: 'Target Tons', format: dec },
} as const;

const seasonColumns = (first: ColumnDef<SeasonProductionRow>): ColumnDef<SeasonProductionRow>[] => [
  first,
  { key: 'totalOrchards', header: 'Total Orchards', format: int },
  sharedColumns.totalHa,
  sharedColumns.currentTonPerHa,
  sharedColumns.targetTonPerHa,
  { key: 'varianceTonPerHa', header: 'Variance ton/Ha', format: dec, highlightNegative: true },
  sharedColumns.percentOfTarget,
  sharedColumns.currentTons,
  sharedColumns.targetTons,
  { key: 'varianceTons', header: 'Variance Tons', format: dec, highlightNegative: true },
];

const orchardColumns: ColumnDef<OrchardProductionRow>[] = [
  { key: 'orchardNo', header: 'Orchard No.', align: 'right' },
  { key: 'cultivar', header: 'Cultivar' },
  sharedColumns.totalHa,
  sharedColumns.currentTonPerHa,
  sharedColumns.targetTonPerHa,
  { key: 'varianceTonPerHa', header: 'Variance ton/Ha', format: dec },
  sharedColumns.percentOfTarget,
  sharedColumns.currentTons,
  sharedColumns.targetTons,
  { key: 'varianceTons', header: 'Variance Tons', format: dec },
  { key: 'status', header: 'Status' },
];

function ProductionTable<T extends object>({
  title,
  columns,
  rows,
  rowKey,
}: {
  title: string;
  columns: ColumnDef<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
}) {
  return (
    <TableCard title={title}>
      <table className="w-full min-w-[800px]">
        <thead>
          <ColumnHeaders columns={columns} />
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={ROW}>
              {columns.map((c) => {
                const value = row[c.key];
                const negative = c.highlightNegative && (value as number) < 0;
                return (
                  <td
                    key={c.key}
                    className={`${CELL} ${cellAlignment(c)} ${c.key === 'orchardNo' || c.key === 'cultivar' ? 'font-semibold text-gray-900' : ''} ${negative ? 'font-semibold text-red-700' : ''}`}
                  >
                    {c.key === ('status' as string) ? (
                      <StatusText status={value as OrchardProductionRow['status']} />
                    ) : c.format ? (
                      c.format(value)
                    ) : (
                      String(value)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </TableCard>
  );
}

export default function ProductionIndicatorsView({ report }: { report: ProductionIndicatorsReport }) {
  return (
    <div className="space-y-4">
      <ProductionTable
        title="Key Production Indicators"
        columns={seasonColumns({ key: 'season', header: 'Year', align: 'right' })}
        rows={report.keyProductionIndicators}
        rowKey={(r) => r.season}
      />
      <ProductionTable
        title="Production Over the Last 4 Years"
        columns={seasonColumns({ key: 'season', header: 'Season', align: 'right' })}
        rows={report.productionLastFourYears}
        rowKey={(r) => r.season}
      />
      <ProductionTable
        title="Orchard-Specific Production Indicators"
        columns={orchardColumns}
        rows={report.orchardProduction}
        rowKey={(r) => r.orchardNo}
      />
    </div>
  );
}
