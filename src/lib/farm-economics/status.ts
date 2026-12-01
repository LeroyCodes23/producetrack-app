import type { OrchardStatus } from "./types";

const statusLabels: Record<string, OrchardStatus> = {
  "jong blok": "Young Orchard",
  "young block": "Young Orchard",
  "young orchard": "Young Orchard",
  "geen lewering": "No Delivery",
  "no delivery": "No Delivery",
  krities: "Critical",
  critical: "Critical",
  "onder produksie": "Under Production",
  "under production": "Under Production",
  stabiel: "Stable",
  stable: "Stable",
  optimaal: "Optimal",
  optimal: "Optimal",
  "no target": "No Target",
};

export function normalizeOrchardStatus(value: string | null): OrchardStatus | null {
  const key = value?.trim().toLowerCase() ?? "";
  return Object.prototype.hasOwnProperty.call(statusLabels, key) ? statusLabels[key] : null;
}
