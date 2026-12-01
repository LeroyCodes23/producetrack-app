import { NextRequest, NextResponse } from "next/server";
import sql, { getPool } from "@/lib/db";
import { auth } from "@/auth";
import type { OrchardRow, ProducerOption } from "@/lib/farm-economics/types";
import { normalizeOrchardStatus } from "@/lib/farm-economics/status";

const firstSeason = 2023;
const lastSeason = 2026;

interface ProcedureRow {
  Match_Key: string | null;
  Season: string | number | null;
  Pad_Producer: string | null;
  ProducerName: string | null;
  PUC: string | null;
  Orchard: string | null;
  FruitGroup: string | null;
  Cultivar: string | null;
  BIGStatus: string | null;
  Age: number | null;
  U_Hectars: number | null;
  Actual_Ton_Delivered: number | null;
  "Actual ton/Ha": number | null;
  "Target ton/Ha": number | null;
  "% of Target": number | null;
  Status: string | null;
  ProjectionCandidates: number | null;
  HasUnmatchedDelivery: number;
  HasProducerConflict: number;
}

function text(value: string | number | null): string {
  return value == null ? "" : String(value).trim();
}

function numberOrNull(value: number | null, field: string): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Unexpected numeric value in ${field}`);
  }
  return value;
}

function producerOptions(rows: ProcedureRow[]): ProducerOption[] {
  const names = new Map<string, Set<string>>();
  for (const row of rows) {
    const producer = text(row.Pad_Producer);
    if (!producer) continue;
    const labels = names.get(producer) ?? new Set<string>();
    const name = text(row.ProducerName);
    if (name) labels.add(name);
    names.set(producer, labels);
  }
  return [...names].map(([value, labels]) => ({
    value,
    label: labels.size ? [...labels].sort().join(" / ") : `Unnamed producer (${value})`,
  })).sort((a, b) => a.label.localeCompare(b.label) || a.value.localeCompare(b.value));
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function mapRow(row: ProcedureRow): OrchardRow {
  const status = normalizeOrchardStatus(row.Status);
  if (!status) throw new Error(`Unexpected orchard status: ${row.Status}`);
  const percentage = numberOrNull(row["% of Target"], "% of Target");
  return {
    id: text(row.Match_Key),
    orchard: text(row.Orchard),
    variety: text(row.Cultivar) || null,
    age: numberOrNull(row.Age, "Age"),
    totalHa: numberOrNull(row.U_Hectars, "U_Hectars"),
    actualTonDelivered: numberOrNull(row.Actual_Ton_Delivered, "Actual_Ton_Delivered"),
    actualTonHa: numberOrNull(row["Actual ton/Ha"], "Actual ton/Ha"),
    targetTonHa: numberOrNull(row["Target ton/Ha"], "Target ton/Ha"),
    pctTarget: percentage === null ? null : percentage * 100,
    status,
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as typeof session.user & { userType?: unknown; clientNumber?: unknown };
    const role = user.userType;
    const clientNumber = typeof user.clientNumber === "string" ? user.clientNumber.trim() : "";
    if (role !== "Admin" && role !== "Employee" && role !== "Producer") {
      return NextResponse.json({ error: "No role assigned" }, { status: 403 });
    }
    if (role === "Producer" && !clientNumber) {
      return NextResponse.json({ error: "No client number found" }, { status: 403 });
    }

    const params = request.nextUrl.searchParams;
    const optionsOnly = params.get("options") === "1";
    const requestedSeason = params.get("season");
    if (!optionsOnly && (!requestedSeason || !/^\d{4}$/.test(requestedSeason))) {
      return NextResponse.json({ error: "A four-digit season is required" }, { status: 400 });
    }
    const season = optionsOnly ? firstSeason : Number(requestedSeason);
    if (season < firstSeason || season > lastSeason) {
      return NextResponse.json({ error: `Available seasons are ${firstSeason}-${lastSeason}` }, { status: 400 });
    }

    const pool = await getPool(undefined, 120000);
    const result = await pool.request()
      .input("SeasonFrom", sql.Int, season)
      .execute<ProcedureRow>("dbo.stpBI_Orchard_Projection_vs_Delivery");

    if (!result.recordset.columns.ProjectionCandidates
      || !result.recordset.columns.HasUnmatchedDelivery
      || !result.recordset.columns.HasProducerConflict) {
      return NextResponse.json(
        { error: "The reviewed Farm Economics database update has not been applied." },
        { status: 503 }
      );
    }

    if (result.recordset.some((row) => row.HasProducerConflict !== 0)) {
      console.error("farm-economics API: conflicting producer identities in procedure results");
      return NextResponse.json({ error: "Orchard data has conflicting producer identities." }, { status: 500 });
    }

    const authorized = result.recordset.filter((row) => {
      const rowSeason = Number(text(row.Season));
      const owner = text(row.Pad_Producer);
      return owner && rowSeason >= firstSeason && rowSeason <= lastSeason
        && (role !== "Producer" || owner === clientNumber);
    });

    if (optionsOnly) {
      const contexts = [...new Map(authorized.map((row) => {
        const producer = text(row.Pad_Producer);
        const rowSeason = text(row.Season);
        return [JSON.stringify([producer, rowSeason]), { producer, season: rowSeason }];
      })).values()];
      return NextResponse.json({
        producers: producerOptions(authorized),
        seasons: unique(authorized.map((row) => text(row.Season))).reverse(),
        contexts,
      }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const producer = params.get("producer")?.trim() ?? "";
    const puc = params.get("puc")?.trim() ?? "";
    const fruitGroup = params.get("fruitGroup")?.trim() ?? "";
    const bigStatus = params.get("bigStatus")?.trim() ?? "";
    const seasonRows = authorized.filter((row) => text(row.Season) === requestedSeason);
    const producerRows = seasonRows.filter((row) => !producer || text(row.Pad_Producer) === producer);
    const filteredRows = producerRows.filter((row) =>
      (!puc || text(row.PUC) === puc)
      && (!fruitGroup || text(row.FruitGroup) === fruitGroup)
      && (!bigStatus || text(row.BIGStatus) === bigStatus)
    );
    const validRows = filteredRows.filter((row) => text(row.Match_Key) && text(row.Orchard) && text(row.PUC));
    const warnings: string[] = [];
    if (validRows.length !== filteredRows.length) {
      warnings.push("Some records were excluded because their orchard or PUC is missing.");
    }
    if (producerRows.some((row) => (row.ProjectionCandidates ?? 0) > 1)) {
      warnings.push("Some orchards have multiple projection records; the first was selected.");
    }
    if (role === "Producer") {
      warnings.push("Deliveries without a verified producer may be excluded.");
    } else if (seasonRows.some((row) => row.HasUnmatchedDelivery === 1)) {
      warnings.push("Some deliveries could not be matched to a producer and were excluded.");
    }

    return NextResponse.json({
      data: validRows.map(mapRow),
      filterOptions: {
        pucs: unique(producerRows.map((row) => text(row.PUC))),
        fruitGroups: unique(producerRows.map((row) => text(row.FruitGroup))),
        bigStatuses: unique(producerRows.map((row) => text(row.BIGStatus))),
      },
      warnings,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("farm-economics API error:", error);
    return NextResponse.json({ error: "Unable to load Farm Economics data." }, { status: 500 });
  }
}
