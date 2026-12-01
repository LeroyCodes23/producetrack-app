import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { executeQuery } from "@/lib/mssql";

interface ProducerRow {
  value: string;
  name: string | null;
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.user.userType !== "Admin" && session.user.userType !== "Employee") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const rows = await executeQuery<ProducerRow>(`
      SELECT CAST(CLIENTNUMBER AS varchar(50)) AS value,
             COALESCE(
               MAX(CASE WHEN ACCOUNTNUMBER = CAST(CLIENTNUMBER AS varchar(50)) THEN ACCOUNTNAME END),
               MIN(ACCOUNTNAME)
             ) AS name
      FROM GHSSAPSTAGING.dbo.SAPCLIENTACCOUNTS
      WHERE CLIENTNUMBER IS NOT NULL
      GROUP BY CLIENTNUMBER
    `);
    const data = rows.map(({ value, name }) => ({
      value: String(value).trim(),
      label: name?.trim() ? `${name.trim()} (${String(value).trim()})` : String(value).trim(),
    })).sort((a, b) => a.label.localeCompare(b.label));
    return NextResponse.json({ data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("producer-options API error:", error);
    return NextResponse.json({ error: "Unable to load producers." }, { status: 500 });
  }
}
