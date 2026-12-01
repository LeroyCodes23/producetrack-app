"use client";

import { Card } from "@/components/ui/card";
import type { OrchardRow } from "@/lib/farm-economics/types";
import StatusPill from "./StatusPill";

const headingClass = "sticky top-0 z-[1] whitespace-nowrap bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500";
const cellClass = "whitespace-nowrap px-4 py-3 text-sm text-gray-700";
const numericClass = `${cellClass} text-right tabular-nums`;
const decimal = (value: number | null) => value === null ? "-" : value.toFixed(2);

export default function DataTblTable({ data }: { data: OrchardRow[] }) {
  return (
    <Card className="overflow-hidden bg-white">
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[1000px] border-collapse text-left">
          <caption className="sr-only">Orchard performance data</caption>
          <thead>
            <tr>
              <th scope="col" className={headingClass}>Orchard</th>
              <th scope="col" className={headingClass}>Variety</th>
              <th scope="col" className={`${headingClass} text-right`}>Age</th>
              <th scope="col" className={`${headingClass} text-right`}>Total Ha</th>
              <th scope="col" className={`${headingClass} text-right`}>Actual ton Delivered</th>
              <th scope="col" className={`${headingClass} text-right`}>Actual ton/Ha</th>
              <th scope="col" className={`${headingClass} text-right`}>Target ton/Ha</th>
              <th scope="col" className={`${headingClass} text-right`}>% of Target</th>
              <th scope="col" className={headingClass}>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, index) => (
              <tr key={JSON.stringify([row.id, index])} className="border-t border-gray-100 even:bg-gray-50">
                <td className={cellClass}>{row.orchard}</td>
                <td className={cellClass}>{row.variety ?? "-"}</td>
                <td className={numericClass}>{row.age ?? "-"}</td>
                <td className={numericClass}>{decimal(row.totalHa)}</td>
                <td className={numericClass}>{decimal(row.actualTonDelivered)}</td>
                <td className={numericClass}>{decimal(row.actualTonHa)}</td>
                <td className={numericClass}>{decimal(row.targetTonHa)}</td>
                <td className={numericClass}>{row.pctTarget === null ? "-" : `${Math.round(row.pctTarget)}%`}</td>
                <td className={cellClass}><StatusPill status={row.status} /></td>
              </tr>
            ))}
            {data.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500">
                  No orchard data matches the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
