"use client";

import { useEffect, useState, type ReactNode } from "react";
import { formatDecimal, formatInteger, formatPercent } from "@/app/(main)/farm-economics/report/format";
import { SeasonalIndicatorsLoading } from "@/components/farm-economics/PerformanceIndicators";
import StatusPill from "@/components/data-tbl/StatusPill";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { fetchSeasonalSummary } from "@/lib/farm-economics/seasonal-client";
import type { OrchardSeasonalSummary } from "@/lib/types/farm-economics";
import { calculateProductionKPIs } from "@/lib/utils/farm-economics";

type SeasonData = { season: string; data: OrchardSeasonalSummary[] };
type Cell = { value: ReactNode; numeric?: boolean; negative?: boolean };
type TableRow = { key: string; cells: Cell[] };

const seasonHeaders = [
  "Year", "Total Orchards", "Total Ha", "Current ton/Ha", "Target ton/Ha",
  "Variance ton/Ha", "% of Target", "Current Tons", "Target Tons", "Variance Tons",
];
const orchardHeaders = [
  "Orchard No.", "Cultivar", "Total Ha", "Current ton/Ha", "Target ton/Ha",
  "Variance ton/Ha", "% of Target", "Current Tons", "Target Tons", "Variance Tons", "Status",
];

function numberCell(value: number | null, format = formatDecimal, variance = false): Cell {
  return { value: value === null ? "-" : format(value), numeric: true, negative: variance && value !== null && value < 0 };
}

function difference(current: number | null, target: number | null): number | null {
  return current === null || target === null ? null : current - target;
}

function seasonRow({ season, data }: SeasonData): TableRow {
  const kpis = calculateProductionKPIs(data);
  const hasData = data.length > 0;
  return {
    key: season,
    cells: [
      { value: season },
      numberCell(kpis.totalOrchards, formatInteger),
      numberCell(hasData ? kpis.totalHa : null),
      numberCell(hasData ? kpis.currentTonHa : null),
      numberCell(hasData ? kpis.targetTonHa : null),
      numberCell(hasData ? kpis.varianceTonHa : null, formatDecimal, true),
      numberCell(hasData ? kpis.percentTarget : null, formatPercent),
      numberCell(hasData ? kpis.currentTons : null),
      numberCell(hasData ? kpis.targetTons : null),
      numberCell(hasData ? kpis.varianceTons : null, formatDecimal, true),
    ],
  };
}

function orchardRow(row: OrchardSeasonalSummary, index: number): TableRow {
  return {
    key: JSON.stringify([row.Pad_Producer, row.PUC, row.Orchard, row.FruitCode, index]),
    cells: [
      { value: row.Orchard ?? "-" },
      { value: row.Cultivar ?? "-" },
      numberCell(row.U_Hectars),
      numberCell(row["Actual ton/Ha"]),
      numberCell(row["Target ton/Ha"]),
      numberCell(difference(row["Actual ton/Ha"], row["Target ton/Ha"]), formatDecimal, true),
      numberCell(row["% of Target"] === null ? null : row["% of Target"] * 100, formatPercent),
      numberCell(row.Actual_Ton),
      numberCell(row["Target Ton"]),
      numberCell(difference(row.Actual_Ton, row["Target Ton"]), formatDecimal, true),
      { value: <StatusPill status={row.Status} /> },
    ],
  };
}

function ProductionTable({ title, headers, rows }: { title: string; headers: string[]; rows: TableRow[] }) {
  return (
    <Card className="bg-white">
      <CardHeader><h2 className="text-base font-semibold text-gray-900">{title}</h2></CardHeader>
      <CardContent>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[1100px] border-collapse text-left">
            <thead>
              <tr>
                {headers.map((header, index) => (
                  <th key={header} scope="col" className={`sticky top-0 z-[1] whitespace-nowrap bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500 ${index >= 2 && header !== "Status" ? "text-right" : ""}`}>
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-t border-gray-100 even:bg-gray-50">
                  {row.cells.map((cell, index) => (
                    <td key={headers[index]} className={`whitespace-nowrap px-4 py-3 text-sm ${cell.numeric ? "text-right tabular-nums" : "text-left"} ${cell.negative ? "text-red-700" : "text-gray-900"}`}>
                      {cell.value}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={headers.length} className="px-4 py-8 text-center text-sm text-gray-500">No orchard data for the selected farm and season.</td></tr>}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function ProductionReport({ current, history }: { current: SeasonData; history: SeasonData[] }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500">A dash indicates missing or undefined data. Orchard counts use producer, PUC and orchard number.</p>
      <ProductionTable title="Key Production Indicators" headers={seasonHeaders} rows={[seasonRow(current)]} />
      <ProductionTable title="Production Over the Last 4 Years" headers={seasonHeaders} rows={history.map(seasonRow)} />
      <ProductionTable title="Orchard-Specific Production Indicators" headers={orchardHeaders} rows={current.data.map(orchardRow)} />
    </div>
  );
}

export default function ProductionIndicators({
  season, producer, seasons, optionsLoading, optionsError, onRetryOptions,
}: {
  season: string;
  producer: string;
  seasons: string[];
  optionsLoading: boolean;
  optionsError: string | null;
  onRetryOptions: () => void;
}) {
  const [result, setResult] = useState<{ key: string; current: SeasonData; history: SeasonData[] } | { key: string; error: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const historyKey = [...new Set(seasons)].sort((a, b) => b.localeCompare(a)).slice(0, 4).join(",");
  const key = JSON.stringify([season, producer, historyKey, retry]);

  useEffect(() => {
    if (!season) return;
    const controller = new AbortController();
    const historySeasons = historyKey ? historyKey.split(",") : [];
    const requestedSeasons = [...new Set([season, ...historySeasons])];
    async function load() {
      try {
        const results = await Promise.all(requestedSeasons.map(async (year) => ({
          season: year,
          data: await fetchSeasonalSummary(year, producer, controller.signal),
        })));
        const bySeason = new Map(results.map((entry) => [entry.season, entry]));
        const current = bySeason.get(season);
        if (!current) throw new Error("The selected seasonal result is missing.");
        const history = historySeasons.map((year) => {
          const entry = bySeason.get(year);
          if (!entry) throw new Error(`The seasonal result for ${year} is missing.`);
          return entry;
        });
        if (!controller.signal.aborted) {
          setResult({ key, current, history });
        }
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : "Unable to load production indicators." });
      }
    }
    void load();
    return () => controller.abort();
  }, [season, producer, historyKey, key]);

  if (!season) {
    if (optionsLoading) return <p role="status" className="text-sm text-gray-500">Loading farms and seasons...</p>;
    if (optionsError) return <div role="alert" className="space-y-2 text-sm text-red-700"><p>{optionsError}</p><Button variant="outline" size="sm" onClick={onRetryOptions}>Retry</Button></div>;
    return <p className="text-sm text-gray-500">Select a season to view production indicators.</p>;
  }
  if (!result || result.key !== key) {
    return <SeasonalIndicatorsLoading label="Loading production indicators..." />;
  }
  if ("error" in result) return <div role="alert" className="space-y-2 text-sm text-red-700"><p>{result.error}</p><Button variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>Retry</Button></div>;
  return <ProductionReport current={result.current} history={result.history} />;
}
