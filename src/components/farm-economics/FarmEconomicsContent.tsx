"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import DataTblFilters, { type DataTblFilterValues } from "@/components/data-tbl/DataTblFilters";
import DataTblTable from "@/components/data-tbl/DataTblTable";
import OrchardPerformanceChart from "@/components/farm-economics/OrchardPerformanceChart";
import PerformanceIndicators from "@/components/farm-economics/PerformanceIndicators";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { FarmEconomicsData, FarmEconomicsOptions, ProducerOption } from "@/lib/farm-economics/types";
import ProductionIndicators from "@/components/farm-economics/ProductionIndicators";
import { groupByMatchKey } from "@/lib/utils/farm-economics";

function ContextSelect({
  id,
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  options: ProducerOption[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between bg-white font-normal text-gray-900"
          >
            <span className="truncate">{options.find((option) => option.value === value)?.label ?? `Select ${label.toLowerCase()}`}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-gray-500" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[--radix-popover-trigger-width] p-0">
          <Command>
            <CommandInput aria-label={`Search ${label.toLowerCase()}`} placeholder={`Search ${label.toLowerCase()}...`} />
            <CommandList>
              <CommandEmpty>No {label.toLowerCase()} found.</CommandEmpty>
              <CommandGroup>
                {options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.label}
                    onSelect={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                  >
                    <Check className={`mr-2 h-4 w-4 ${value === option.value ? "opacity-100" : "opacity-0"}`} />
                    {option.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (response.redirected) throw new Error("Please sign in again to view Farm Economics.");
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The server returned an unexpected response.");
  }
  const body: unknown = await response.json();
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error
      : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return body as T;
}

export default function FarmEconomicsContent({ standalone = false }: { standalone?: boolean }) {
  const [filters, setFilters] = useState<DataTblFilterValues>({
    producer: "", season: "", puc: "", fruitGroup: "", bigStatus: "",
  });
  const [options, setOptions] = useState<FarmEconomicsOptions | null>(null);
  const [report, setReport] = useState<FarmEconomicsData | null>(null);
  const [filterOptions, setFilterOptions] = useState<FarmEconomicsData["filterOptions"]>({
    pucs: [], fruitGroups: [], bigStatuses: [],
  });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [reportRetry, setReportRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<FarmEconomicsOptions>("/api/farm-economics?options=1", controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setOptions(result);
        const season = result.seasons[0] ?? "";
        const producer = result.contexts.find((context) => context.season === season)?.producer ?? "";
        setReportLoading(Boolean(season));
        setReportError(null);
        setReport(null);
        setFilters({ producer, season, puc: "", fruitGroup: "", bigStatus: "" });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setOptionsError(error instanceof Error ? error.message : "Unable to load filter options.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setOptionsLoading(false);
      });
    return () => controller.abort();
  }, [optionsRetry]);

  useEffect(() => {
    if (!filters.season) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ season: filters.season });
    if (filters.producer) params.set("producer", filters.producer);
    if (filters.puc) params.set("puc", filters.puc);
    if (filters.fruitGroup) params.set("fruitGroup", filters.fruitGroup);
    if (filters.bigStatus) params.set("bigStatus", filters.bigStatus);
    fetchJson<FarmEconomicsData>(`/api/farm-economics?${params}`, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setReport(result);
        setFilterOptions(result.filterOptions);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setReportError(error instanceof Error ? error.message : "Unable to load orchard data.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setReportLoading(false);
      });
    return () => controller.abort();
  }, [filters, reportRetry]);

  function updateFilter(field: keyof DataTblFilterValues, value: string) {
    setReportLoading(true);
    setReportError(null);
    setReport(null);
    if (field === "producer" || field === "season") {
      setFilterOptions({ pucs: [], fruitGroups: [], bigStatuses: [] });
    }
    setFilters((current) => ({
      ...current,
      ...(field === "producer" || field === "season" ? { puc: "", fruitGroup: "", bigStatus: "" } : {}),
      [field]: value,
    }));
  }

  function retryOptions() {
    setOptionsLoading(true);
    setOptionsError(null);
    setOptionsRetry((value) => value + 1);
  }

  function retryReport() {
    setReportLoading(true);
    setReportError(null);
    setReport(null);
    setReportRetry((value) => value + 1);
  }

  const groupedRows = useMemo(() => (report ? groupByMatchKey(report.data) : []), [report]);

  const overview = (
    <>
      <DataTblFilters
        values={filters}
        producers={options?.producers ?? []}
        seasons={options?.seasons ?? []}
        pucs={filterOptions.pucs}
        fruitGroups={filterOptions.fruitGroups}
        bigStatuses={filterOptions.bigStatuses}
        disabled={optionsLoading || reportLoading || !filters.season}
        onChange={updateFilter}
      />
      {optionsLoading && <p role="status" className="text-sm text-gray-500">Loading farms and seasons...</p>}
      {options && options.seasons.length === 0 && <p className="text-sm text-gray-500">No farms or seasons are available.</p>}
      {optionsError && (
        <div role="alert" className="space-y-2 text-sm text-red-700">
          <p>{optionsError}</p>
          <Button variant="outline" size="sm" onClick={retryOptions}>Retry</Button>
        </div>
      )}
      {reportLoading && <p role="status" className="text-sm text-gray-500">Loading orchard data...</p>}
      {reportError && (
        <div role="alert" className="space-y-2 text-sm text-red-700">
          <p>{reportError}</p>
          <Button variant="outline" size="sm" onClick={retryReport}>Retry</Button>
        </div>
      )}
      {report && (
        <>
          {report.warnings.map((warning) => <p key={warning} className="text-sm text-amber-700">{warning}</p>)}
          <DataTblTable data={groupedRows} />
          <OrchardPerformanceChart data={groupedRows} season={filters.season} />
        </>
      )}
    </>
  );

  if (standalone) return <div className="space-y-6">{overview}</div>;

  return (
    <div className="flex-1 space-y-4 p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">Farm Economics</h2>
      </div>

      <Card className="w-full max-w-md bg-white">
        <CardContent className="space-y-4 p-6">
          <ContextSelect
            id="farm-context"
            label="Farm"
            options={[{ value: "", label: "All farms" }, ...(options?.producers ?? [])]}
            value={filters.producer}
            onChange={(value) => updateFilter("producer", value)}
            disabled={optionsLoading || !options?.seasons.length}
          />
          <ContextSelect
            id="season-context"
            label="Season"
            options={(options?.seasons ?? []).map((value) => ({ value, label: value }))}
            value={filters.season}
            onChange={(value) => updateFilter("season", value)}
            disabled={optionsLoading || !options?.seasons.length}
          />
        </CardContent>
      </Card>

      <Tabs defaultValue="overview">
        <div className="overflow-x-auto">
          <TabsList className="w-full min-w-[520px] justify-start bg-gray-100">
            <TabsTrigger value="overview" className="flex-1 data-[state=active]:bg-white">
              Overview Tabs
            </TabsTrigger>
            <TabsTrigger value="performance" className="flex-1 data-[state=active]:bg-white">
              Performance Indicators
            </TabsTrigger>
            <TabsTrigger value="production" className="flex-1 data-[state=active]:bg-white">
              Production Indicators
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="overview" className="mt-4 space-y-4">
          {overview}
        </TabsContent>
        <TabsContent value="performance" className="mt-4 space-y-4">
          <PerformanceIndicators
            season={filters.season}
            producer={filters.producer}
            optionsLoading={optionsLoading}
            optionsError={optionsError}
            onRetryOptions={retryOptions}
          />
        </TabsContent>
        <TabsContent value="production" className="mt-4">
          <ProductionIndicators
            season={filters.season}
            producer={filters.producer}
            seasons={options?.seasons ?? []}
            optionsLoading={optionsLoading}
            optionsError={optionsError}
            onRetryOptions={retryOptions}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
