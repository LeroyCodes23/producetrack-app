"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { OrchardRow } from "@/lib/farm-economics/types";

const ACTUAL_COLOR = "#1e3a8a";
const TARGET_COLOR = "#f97316";
const BAR_GROUP_WIDTH = 56;

const format = (value: number) => value.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface TooltipEntry {
  dataKey?: string | number;
  name?: string | number;
  value?: number | string;
  color?: string;
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipEntry[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-gray-900">Orchard {label}</p>
      {payload.map((entry) => (
        <p key={String(entry.dataKey)} className="flex items-center gap-2 text-gray-600">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
          <span>{entry.name}:</span>
          <span className="font-semibold text-gray-900">{format(Number(entry.value ?? 0))}</span>
        </p>
      ))}
    </div>
  );
}

export default function OrchardPerformanceChart({ data, season }: { data: OrchardRow[]; season?: string }) {
  const chartData = data.map((row) => ({
    orchard: row.orchard,
    actual: row.actualTonHa ?? 0,
    target: row.targetTonHa ?? 0,
  }));

  return (
    <Card className="bg-white shadow-sm">
      <CardHeader>
        <h2 className="text-base font-semibold text-gray-900">
          {season ? `Actual vs Target - ${season}` : "Actual vs Target"}
        </h2>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <p className="py-12 text-center text-sm text-gray-500">No orchard data to chart.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="h-80" style={{ minWidth: Math.max(600, chartData.length * BAR_GROUP_WIDTH) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 24, left: 16 }} barGap={2} accessibilityLayer>
                  <CartesianGrid stroke="#e5e7eb" vertical={false} />
                  <XAxis
                    dataKey="orchard"
                    interval={0}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#6b7280", fontSize: 12 }}
                    label={{ value: "Orchard", position: "insideBottom", offset: -12, fill: "#6b7280", fontSize: 12 }}
                  />
                  <YAxis
                    domain={[0, (max: number) => Math.max(20, Math.ceil(max / 20) * 20)]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#6b7280", fontSize: 12 }}
                    label={{ value: "ton/ha", angle: -90, position: "insideLeft", fill: "#6b7280", fontSize: 12 }}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f3f4f6" }} />
                  <Legend verticalAlign="top" height={36} />
                  <Bar dataKey="actual" name="Actual ton/ha" fill={ACTUAL_COLOR} radius={[2, 2, 0, 0]} />
                  <Bar dataKey="target" name="Target ton/ha" fill={TARGET_COLOR} radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
