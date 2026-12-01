"use client";

import { useEffect, useState } from "react";
import KpiOverview from "@/components/farm-economics/KpiOverview";
import StatusPill from "@/components/data-tbl/StatusPill";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatDecimal, formatInteger, formatPercent } from "@/app/(main)/farm-economics/report/format";
import { fetchSeasonalSummary } from "@/lib/farm-economics/seasonal-client";
import type { OrchardSeasonalSummary } from "@/lib/types/farm-economics";
import { calculateSeasonalKPIs, calculateStatusSummary } from "@/lib/utils/farm-economics";

export function SeasonalIndicatorsLoading({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-3">
      <p className="text-sm text-gray-500">{label}</p>
      <div aria-hidden="true" className="h-32 animate-pulse rounded-lg bg-gray-100" />
      <div aria-hidden="true" className="h-48 animate-pulse rounded-lg bg-gray-100" />
    </div>
  );
}

export function SeasonalReport({ data }: { data: OrchardSeasonalSummary[] }) {
  const kpis = calculateSeasonalKPIs(data);
  const summary = calculateStatusSummary(data);
  const heading = "sticky top-0 z-[1] whitespace-nowrap bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500";
  const cell = "whitespace-nowrap px-4 py-3 text-sm text-gray-700";
  const numeric = `${cell} text-right tabular-nums`;
  const decimal = (value: number | null) => value === null ? "-" : formatDecimal(value);
  const hasMissingValues = data.some((row) => Object.values(row).some((value) => value === null));
  return (
    <>
      {hasMissingValues && <p className="text-sm text-amber-700">Some data is missing. A dash indicates a missing value or an aggregate that cannot be calculated.</p>}
      <KpiOverview data={{
        totalOrchards: kpis.totalOrchards,
        criticalOrchards: kpis.criticalOrchards,
        totalHa: kpis.totalHa,
        totalBearingHa: kpis.totalBearingHa,
        totalBinsDelivered: kpis.totalBinsDelivered,
        avgTonPerHa: kpis.avgTonHa,
        avgTargetTonPerHa: kpis.avgTargetTonHa,
        avgKgPerTree: kpis.avgKgTree,
        avgTargetKgPerTree: kpis.avgTargetKgTree,
        percentOfTarget: kpis.percentTarget,
      }} />
      <Card className="bg-white">
        <CardHeader><h2 className="text-base font-semibold text-gray-900">Status Summary</h2></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left">
              <thead>
                <tr className="border-b border-gray-100 text-xs font-medium uppercase tracking-wide text-gray-500">
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Number of Blocks</th>
                  <th scope="col" className="px-4 py-3">% of Total</th>
                  <th scope="col" className="px-4 py-3">Recommended Focus by Status</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((row) => (
                  <tr key={row.status} className="border-b border-gray-100 last:border-b-0">
                    <td className="px-4 py-3"><StatusPill status={row.status} /></td>
                    <td className="px-4 py-3 text-sm tabular-nums text-gray-600">{formatInteger(row.count)}</td>
                    <td className="px-4 py-3 text-sm tabular-nums text-gray-600">{formatPercent(row.percentage)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{row.focus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      <Card className="overflow-hidden bg-white">
        <CardHeader><h2 className="text-base font-semibold text-gray-900">Orchard Performance Summary</h2></CardHeader>
        <CardContent>
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[1100px] border-collapse text-left">
              <thead>
                <tr>
                  <th scope="col" className={heading}>Orchard No.</th>
                  <th scope="col" className={heading}>Cultivar</th>
                  {["Total Ha", "Current ton/ha", "Target ton/ha", "Current kg/tree", "Target kg/tree", "% of Target"].map((label) => (
                    <th key={label} scope="col" className={`${heading} text-right`}>{label}</th>
                  ))}
                  <th scope="col" className={heading}>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row, index) => (
                  <tr key={JSON.stringify([row.Pad_Producer, row.PUC, row.Orchard, row.FruitCode, index])} className="border-t border-gray-100 even:bg-gray-50">
                    <td className={cell}>{row.Orchard ?? "-"}</td>
                    <td className={cell}>{row.FruitCode ?? "-"}</td>
                    <td className={numeric}>{decimal(row.U_Hectars)}</td>
                    <td className={numeric}>{decimal(row["Actual ton/Ha"])}</td>
                    <td className={numeric}>{decimal(row["Target ton/Ha"])}</td>
                    <td className={numeric}>{decimal(row["Actual kg/Tree"])}</td>
                    <td className={numeric}>{decimal(row["Target kg/Tree"])}</td>
                    <td className={numeric}>{row["% of Target"] === null ? "-" : formatPercent(row["% of Target"] * 100)}</td>
                    <td className={cell}><StatusPill status={row.Status} /></td>
                  </tr>
                ))}
                {data.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500">No orchard data for the selected farm and season.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </>
  );
}

export default function PerformanceIndicators({
  season, producer, optionsLoading, optionsError, onRetryOptions,
}: {
  season: string;
  producer: string;
  optionsLoading: boolean;
  optionsError: string | null;
  onRetryOptions: () => void;
}) {
  const [result, setResult] = useState<{ key: string; data?: OrchardSeasonalSummary[]; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([season, producer, retry]);

  useEffect(() => {
    if (!season) return;
    const controller = new AbortController();
    async function load() {
      try {
        const data = await fetchSeasonalSummary(season, producer, controller.signal);
        if (!controller.signal.aborted) setResult({ key, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : "Unable to load performance indicators." });
      }
    }
    void load();
    return () => controller.abort();
  }, [season, producer, key]);

  if (!season) {
    if (optionsLoading) return <p role="status" className="text-sm text-gray-500">Loading farms and seasons...</p>;
    if (optionsError) return <div role="alert" className="space-y-2 text-sm text-red-700"><p>{optionsError}</p><Button variant="outline" size="sm" onClick={onRetryOptions}>Retry</Button></div>;
    return <p className="text-sm text-gray-500">Select a season to view performance indicators.</p>;
  }
  if (!result || result.key !== key) return <SeasonalIndicatorsLoading label="Loading performance indicators..." />;
  if (result.error) return <div role="alert" className="space-y-2 text-sm text-red-700"><p>{result.error}</p><Button variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>Retry</Button></div>;
  return result.data ? <SeasonalReport data={result.data} /> : null;
}
