import type { ReactNode } from 'react';
import Image from 'next/image';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { STATUS_CONFIG, type ColumnDef } from './config';
import { formatDecimal, formatInteger, formatPercent } from './format';
import type {
  FarmDetailsData,
  KeyPerformanceOverviewData,
  OrchardPerformanceRow,
  ReportHeaderData,
  StatusKey,
  StatusSummaryRow,
} from './model';

export const CELL = 'px-4 py-3 align-middle text-sm text-gray-600';
export const ROW = 'border-b border-gray-100 last:border-b-0';
const HEAD = 'px-4 py-3 text-left align-middle text-xs font-medium uppercase tracking-wide text-gray-400';

export function StatusText({ status }: { status: StatusKey }) {
  const { label, className } = STATUS_CONFIG[status];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{label}</span>;
}

export function TableCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="bg-white">
      <CardHeader className="pb-2">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">{children}</div>
      </CardContent>
    </Card>
  );
}

export function cellAlignment<T>(column: ColumnDef<T>) {
  return column.align === 'right' || (column.align !== 'left' && column.format)
    ? 'text-right tabular-nums'
    : 'text-left';
}

export function ReportHeader({ data }: { data: ReportHeaderData }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-4 text-xs">
      <div>
        {data.titleLines.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </div>
      <div className="text-center">
        <div>{data.companyName}</div>
        <div>{data.tagline}</div>
      </div>
      <div className="flex h-14 justify-end">
        {data.logoUrl && <Image src={data.logoUrl} alt="Company logo" width={120} height={56} unoptimized className="h-full w-auto" />}
      </div>
    </div>
  );
}

export function FarmDetails({ data }: { data: FarmDetailsData }) {
  const rows: [string, string][] = [
    ['FARM', data.farm],
    ['SEASON', data.season],
  ];
  return (
    <Card className="w-full max-w-sm bg-white">
      <CardContent className="pt-6">
        <dl className="space-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-4">
              <dt className="w-20 text-xs font-medium uppercase tracking-wide text-gray-400">{label}</dt>
              <dd className="font-semibold text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export function ColumnHeaders<T>({ columns }: { columns: ColumnDef<T>[] }) {
  return (
    <tr className="border-b border-gray-100">
      {columns.map((c) => (
        <th key={c.key} scope="col" className={HEAD}>
          {c.header}
        </th>
      ))}
    </tr>
  );
}

const keyPerformanceColumns: ColumnDef<KeyPerformanceOverviewData>[] = [
  { key: 'totalOrchards', header: 'Total Orchards', format: (v) => formatInteger(v as number) },
  { key: 'criticalOrchards', header: 'Critical Orchards', format: (v) => formatInteger(v as number) },
  { key: 'totalHa', header: 'Total Ha', format: (v) => formatDecimal(v as number) },
  { key: 'totalBearingHa', header: 'Total Bearing Ha', format: (v) => formatDecimal(v as number) },
  { key: 'totalBinsDelivered', header: 'Total Bins Delivered', format: (v) => formatInteger(v as number) },
  { key: 'avgTonPerHa', header: 'Avg. ton/Ha', format: (v) => formatDecimal(v as number) },
  { key: 'avgTargetTonPerHa', header: 'Avg. Target ton/Ha', format: (v) => formatDecimal(v as number) },
  { key: 'avgKgPerTree', header: 'Avg. Kg/Tree', format: (v) => formatDecimal(v as number) },
  { key: 'avgTargetKgPerTree', header: 'Avg. Target Kg/Tree', format: (v) => formatDecimal(v as number) },
  { key: 'percentOfTarget', header: '% of Target', format: (v) => formatPercent(v as number) },
];

export function KeyPerformanceTable({ data }: { data: KeyPerformanceOverviewData }) {
  return (
    <TableCard title="Key Performance Overview">
      <table className="w-full min-w-[800px]">
        <thead>
          <ColumnHeaders columns={keyPerformanceColumns} />
        </thead>
        <tbody>
          <tr className={ROW}>
            {keyPerformanceColumns.map((c) => (
              <td key={c.key} className={`${CELL} ${cellAlignment(c)}`}>
                {c.format!(data[c.key])}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </TableCard>
  );
}

const statusSummaryColumns: ColumnDef<StatusSummaryRow>[] = [
  { key: 'status', header: 'Status' },
  { key: 'blockCount', header: 'Number of Blocks', format: (v) => formatInteger(v as number) },
  { key: 'percentOfTotal', header: '% of Total', format: (v) => formatPercent(v as number) },
  { key: 'recommendedFocus', header: 'Recommended Focus by Status', align: 'left' },
];

export function StatusSummaryTable({ rows }: { rows: StatusSummaryRow[] }) {
  return (
    <TableCard title="Status Summary">
      <table className="w-full min-w-[600px]">
        <colgroup>
          <col className="w-24" />
          <col className="w-24" />
          <col className="w-24" />
          <col />
        </colgroup>
        <thead>
          <ColumnHeaders columns={statusSummaryColumns} />
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.status} className={ROW}>
              {statusSummaryColumns.map((c) => (
                <td key={c.key} className={`${CELL} ${cellAlignment(c)}`}>
                  {c.key === 'status' ? (
                    <StatusText status={row.status} />
                  ) : c.format ? (
                    c.format(row[c.key])
                  ) : (
                    String(row[c.key])
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableCard>
  );
}

const orchardColumns: ColumnDef<OrchardPerformanceRow>[] = [
  { key: 'orchardNo', header: 'Orchard No.', align: 'right' },
  { key: 'cultivar', header: 'Cultivar' },
  { key: 'totalHa', header: 'Total Ha', format: (v) => formatDecimal(v as number) },
  { key: 'currentTonPerHa', header: 'Current ton/Ha', format: (v) => formatDecimal(v as number) },
  { key: 'targetTonPerHa', header: 'Target ton/Ha', format: (v) => formatDecimal(v as number) },
  { key: 'currentKgPerTree', header: 'Current Kg/Tree', format: (v) => formatDecimal(v as number) },
  { key: 'targetKgPerTree', header: 'Target Kg/Tree', format: (v) => formatDecimal(v as number) },
  { key: 'percentOfTarget', header: '% of Target', format: (v) => formatPercent(v as number) },
  { key: 'status', header: 'Status' },
];

export function OrchardPerformanceTable({ rows }: { rows: OrchardPerformanceRow[] }) {
  return (
    <TableCard title="Orchard Performance Summary">
      <table className="w-full min-w-[700px]">
        <thead>
          <ColumnHeaders columns={orchardColumns} />
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.orchardNo} className={ROW}>
              {orchardColumns.map((c) => (
                <td key={c.key} className={`${CELL} ${cellAlignment(c)} ${c.key === 'orchardNo' || c.key === 'cultivar' ? 'font-semibold text-gray-900' : ''}`}>
                  {c.key === 'status' ? (
                    <StatusText status={row.status} />
                  ) : c.format ? (
                    c.format(row[c.key])
                  ) : (
                    String(row[c.key])
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableCard>
  );
}
