"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatDecimal, formatInteger, formatPercent } from "@/app/(main)/farm-economics/report/format";
import type { KeyPerformanceOverviewData } from "@/app/(main)/farm-economics/report/model";

type NullableKpis = { [K in keyof KeyPerformanceOverviewData]: number | null };

export default function KpiOverview({ data }: { data: NullableKpis }) {
  const display = (value: number | null, format: (value: number) => string) => value === null ? "-" : format(value);
  const metrics = [
    { label: "Total Orchards", value: display(data.totalOrchards, formatInteger) },
    { label: "Critical Orchards", value: display(data.criticalOrchards, formatInteger) },
    { label: "Total Ha", value: display(data.totalHa, formatDecimal) },
    { label: "Total Bearing Ha", value: display(data.totalBearingHa, formatDecimal) },
    { label: "Total Bins Delivered", value: display(data.totalBinsDelivered, formatInteger) },
    { label: "Avg. ton/ha", value: display(data.avgTonPerHa, formatDecimal) },
    { label: "Avg. Target ton/ha", value: display(data.avgTargetTonPerHa, formatDecimal) },
    { label: "Avg. kg/tree", value: display(data.avgKgPerTree, formatDecimal) },
    { label: "Avg. Target kg/tree", value: display(data.avgTargetKgPerTree, formatDecimal) },
    { label: "% of Target", value: display(data.percentOfTarget, formatPercent) },
  ];

  return (
    <Card className="bg-white">
      <CardHeader>
        <h2 className="text-base font-semibold text-gray-900">Key Performance Overview</h2>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 lg:grid-cols-5">
          {metrics.map((metric) => (
            <div key={metric.label} className="space-y-2 text-center">
              <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{metric.label}</dt>
              <dd className="text-lg font-semibold tabular-nums text-gray-900">{metric.value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
