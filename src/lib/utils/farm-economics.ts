import type { OrchardSeasonalSummary } from "@/lib/types/farm-economics";
import type { OrchardGroup, OrchardRow, OrchardStatus } from "@/lib/farm-economics/types";
import { normalizeOrchardStatus } from "@/lib/farm-economics/status";

const statuses = [
  { status: "Young Orchard", focus: "Orchard younger than 3 years." },
  { status: "Optimal", focus: "Maintain strategy and monitor stability." },
  { status: "Stable", focus: "Fine-tune nutrition and irrigation." },
  { status: "Under Production", focus: "Set strategy, nutrition and pruning." },
  { status: "Critical", focus: "Soil analysis, root health, irrigation, pruning and cultivar-related issues." },
] as const;

export function seasonalStatus(value: string | null) {
  const label = value?.trim() ?? "";
  const normalized = normalizeOrchardStatus(value);
  const known = statuses.find((item) => item.status === normalized);
  if (known) return known;
  if (normalized === "No Delivery") {
    return { status: normalized, focus: "No recommendation available." };
  }
  if (normalized === "No Target") {
    return { status: normalized, focus: "Check orchard age, target ton/ha and hectares." };
  }
  return { status: label || "Unknown", focus: "No recommendation available." };
}

function sumOrchardField(rows: OrchardRow[], field: "actualTonDelivered" | "totalHa"): number {
  return rows.reduce((total, row) => total + (row[field] ?? 0), 0);
}

function statusForGroupedOrchard(
  age: number | null,
  hasNoDelivery: boolean,
  targetTonHa: number | null,
  pctTargetTonHa: number | null,
  fallback: OrchardStatus,
): OrchardStatus {
  if (age === null) return "No Target";
  if (age <= 3) return "Young Orchard";
  if (hasNoDelivery) return "No Delivery";
  if (targetTonHa === null || targetTonHa === 0) return "No Target";
  if (pctTargetTonHa === null) return fallback;
  if (pctTargetTonHa <= 0.75) return "Critical";
  if (pctTargetTonHa <= 0.85) return "Under Production";
  if (pctTargetTonHa <= 1) return "Stable";
  return "Optimal";
}

export function groupByMatchKey(rows: OrchardRow[]): OrchardGroup[] {
  const groups = new Map<string, OrchardRow[]>();
  for (const row of rows) {
    const group = groups.get(row.id);
    if (group) group.push(row);
    else groups.set(row.id, [row]);
  }

  return [...groups.entries()].map(([id, group]) => {
    const totalHa = sumOrchardField(group, "totalHa");
    const actualTonDelivered = sumOrchardField(group, "actualTonDelivered");
    const targets = group.flatMap((row) => row.targetTonHa === null ? [] : [row.targetTonHa]);
    const targetTonHa = targets.length ? Math.max(...targets) : null;
    const actualTonHa = totalHa > 0 ? actualTonDelivered / totalHa : 0;
    const pctTargetTonHa = targetTonHa !== null && targetTonHa !== 0
      ? actualTonHa / targetTonHa
      : null;
    const age = group.find((row) => row.age !== null)?.age ?? null;
    const source = group[0];
    const status = group.length === 1 ? source.status : statusForGroupedOrchard(
      age,
      group.some((row) => row.status === "No Delivery"),
      targetTonHa,
      pctTargetTonHa,
      source.status,
    );

    return {
      ...source,
      id,
      age,
      totalHa,
      actualTonDelivered,
      actualTonHa,
      targetTonHa,
      pctTargetTonHa,
      pctTarget: pctTargetTonHa === null ? null : pctTargetTonHa * 100,
      status,
    };
  });
}

type NumericField = "U_Hectars" | "Bins_Delivered" | "Actual ton/Ha" | "Target ton/Ha" | "Actual kg/Tree" | "Target kg/Tree" | "Actual_Ton" | "Target Ton";

function sumSeasonalField(data: OrchardSeasonalSummary[], field: NumericField): number | null {
  let total = 0;
  for (const row of data) {
    const value = row[field];
    if (value === null) return null;
    if (!Number.isFinite(value)) throw new Error(`Invalid numeric field: ${field}`);
    total += value;
  }
  return total;
}

function averageSeasonalField(data: OrchardSeasonalSummary[], field: NumericField): number | null {
  const total = sumSeasonalField(data, field);
  return total === null ? null : data.length ? total / data.length : 0;
}

function weightedTonHa(totalTons: number | null, totalHa: number | null): number | null {
  return totalTons === null || totalHa === null || totalHa <= 0 ? null : totalTons / totalHa;
}

export function calculateSeasonalKPIs(data: OrchardSeasonalSummary[]) {
  const totalOrchards = data.length;
  const sum = (field: NumericField) => sumSeasonalField(data, field);
  const average = (field: NumericField) => averageSeasonalField(data, field);
  const totalHa = sum("U_Hectars");
  const avgTonHa = weightedTonHa(sum("Actual_Ton"), totalHa);
  const avgTargetTonHa = weightedTonHa(sum("Target Ton"), totalHa);
  return {
    totalOrchards,
    criticalOrchards: data.filter((row) => seasonalStatus(row.Status).status === "Critical").length,
    totalHa,
    totalBearingHa: totalHa,
    totalBinsDelivered: sum("Bins_Delivered"),
    avgTonHa,
    avgTargetTonHa,
    avgKgTree: average("Actual kg/Tree"),
    avgTargetKgTree: average("Target kg/Tree"),
    percentTarget: avgTonHa === null || avgTargetTonHa === null ? null : avgTargetTonHa === 0 ? 0 : (avgTonHa / avgTargetTonHa) * 100,
  };
}

export function calculateProductionKPIs(data: OrchardSeasonalSummary[]) {
  const hasMissingIdentity = data.some((row) => !row.Pad_Producer.trim() || !row.PUC?.trim() || !row.Orchard?.trim());
  const totalOrchards = hasMissingIdentity ? null : new Set(
    data.map((row) => JSON.stringify([row.Pad_Producer.trim(), row.PUC?.trim(), row.Orchard?.trim()]))
  ).size;
  const totalHa = sumSeasonalField(data, "U_Hectars");
  const currentTons = sumSeasonalField(data, "Actual_Ton");
  const targetTons = sumSeasonalField(data, "Target Ton");
  const currentTonHa = weightedTonHa(currentTons, totalHa);
  const targetTonHa = weightedTonHa(targetTons, totalHa);
  return {
    totalOrchards,
    totalHa,
    currentTonHa,
    targetTonHa,
    varianceTonHa: currentTonHa === null || targetTonHa === null ? null : currentTonHa - targetTonHa,
    percentTarget: currentTonHa === null || targetTonHa === null || targetTonHa === 0 ? null : (currentTonHa / targetTonHa) * 100,
    currentTons,
    targetTons,
    varianceTons: currentTons === null || targetTons === null ? null : currentTons - targetTons,
  };
}

export function calculateStatusSummary(data: OrchardSeasonalSummary[]) {
  const counts = new Map<string, { status: string; count: number; focus: string }>(
    statuses.map(({ status, focus }) => [status, { status, count: 0, focus }])
  );
  for (const row of data) {
    const { status, focus } = seasonalStatus(row.Status);
    const entry = counts.get(status) ?? { status, count: 0, focus };
    entry.count += 1;
    counts.set(status, entry);
  }
  return [...counts.values()].map((entry) => ({
    ...entry,
    percentage: data.length ? (entry.count / data.length) * 100 : 0,
  }));
}
