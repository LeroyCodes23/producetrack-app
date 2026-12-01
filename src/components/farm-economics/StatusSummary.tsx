"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatInteger, formatPercent } from "@/app/(main)/farm-economics/report/format";
import type { StatusKey, StatusSummaryRow } from "@/app/(main)/farm-economics/report/model";

const statusStyles: Record<StatusKey, { label: string; className: string }> = {
  youngBlock: { label: "Young Block", className: "bg-blue-100 text-blue-700" },
  optimal: { label: "Optimal", className: "bg-green-100 text-green-700" },
  stable: { label: "Stable", className: "bg-teal-100 text-teal-700" },
  underProduction: { label: "Under Production", className: "bg-purple-100 text-purple-700" },
  critical: { label: "Critical", className: "bg-red-100 text-red-700" },
};

export default function StatusSummary({ rows }: { rows: StatusSummaryRow[] }) {
  return (
    <Card className="bg-white">
      <CardHeader>
        <h2 className="text-base font-semibold text-gray-900">Status Summary</h2>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left">
            <thead>
              <tr className="border-b border-gray-100 text-xs font-medium uppercase tracking-wide text-gray-500">
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 font-medium">Number of Blocks</th>
                <th scope="col" className="px-4 py-3 font-medium">% of Total</th>
                <th scope="col" className="px-4 py-3 font-medium">Recommended Focus by Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const status = statusStyles[row.status];
                return (
                  <tr key={row.status} className="border-b border-gray-100 last:border-b-0">
                    <td className="px-4 py-3">
                      <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm tabular-nums text-gray-600">{formatInteger(row.blockCount)}</td>
                    <td className="px-4 py-3 text-sm tabular-nums text-gray-600">{formatPercent(row.percentOfTotal)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{row.recommendedFocus}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
