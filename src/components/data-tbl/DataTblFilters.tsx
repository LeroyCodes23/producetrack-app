"use client";

import { Card, CardContent } from "@/components/ui/card";
import type { ProducerOption } from "@/lib/farm-economics/types";

export interface DataTblFilterValues {
  producer: string;
  season: string;
  puc: string;
  fruitGroup: string;
  bigStatus: string;
}

export default function DataTblFilters({
  values,
  producers,
  seasons,
  pucs,
  fruitGroups,
  bigStatuses,
  disabled,
  onChange,
}: {
  values: DataTblFilterValues;
  producers: ProducerOption[];
  seasons: string[];
  pucs: string[];
  fruitGroups: string[];
  bigStatuses: string[];
  disabled: boolean;
  onChange: (field: keyof DataTblFilterValues, value: string) => void;
}) {
  const filters: { field: keyof DataTblFilterValues; label: string; options: ProducerOption[] }[] = [
    { field: "producer", label: "Producer", options: producers },
    { field: "puc", label: "PUC", options: pucs.map((value) => ({ value, label: value })) },
    { field: "season", label: "Season", options: seasons.map((value) => ({ value, label: value })) },
    { field: "fruitGroup", label: "Fruit Group", options: fruitGroups.map((value) => ({ value, label: value })) },
    { field: "bigStatus", label: "BigStatus", options: bigStatuses.map((value) => ({ value, label: value })) },
  ];

  return (
    <Card className="bg-white">
      <CardContent className="p-6">
        <div className="flex flex-wrap gap-4">
          {filters.map((filter) => (
            <div key={filter.field} className="min-w-[160px] flex-1 space-y-2">
              <label htmlFor={`table-${filter.field}`} className="block text-sm font-semibold text-gray-700">
                {filter.label}
              </label>
              <select
                id={`table-${filter.field}`}
                disabled={disabled}
                value={values[filter.field]}
                onChange={(event) => onChange(filter.field, event.target.value)}
                className="h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {filter.field !== "season" && <option value="">All {filter.label}</option>}
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
