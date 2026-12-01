import type { Session } from "next-auth";

type ScopeResult =
  | { clientNumber: string | null; error?: never; status?: never }
  | { clientNumber?: never; error: string; status: number };

export const producerBinFilter = `(
  (
    bins.CLIENT = @clientNumber
    OR EXISTS (
      SELECT 1
      FROM GHSSAPSTAGING.dbo.SAPCLIENTACCOUNTS AS accounts
      WHERE CAST(accounts.CLIENTNUMBER AS varchar(50)) = @clientNumber
        AND accounts.ACCOUNTNUMBER COLLATE Latin1_General_CI_AS = bins.CLIENT COLLATE Latin1_General_CI_AS
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM GHSSAPSTAGING.dbo.SAPCLIENTACCOUNTS AS accounts
    WHERE accounts.ACCOUNTNUMBER COLLATE Latin1_General_CI_AS = bins.CLIENT COLLATE Latin1_General_CI_AS
      AND (accounts.CLIENTNUMBER IS NULL OR CAST(accounts.CLIENTNUMBER AS varchar(50)) <> @clientNumber)
  )
)`;

export function resolveProducerScope(
  user: Session["user"],
  requestedProducer: string | null,
): ScopeResult {
  const role = user.userType;
  if (role !== "Admin" && role !== "Employee" && role !== "Producer") {
    return { error: "No role assigned", status: 403 };
  }
  const requested = requestedProducer?.trim() ?? "";
  if (requestedProducer !== null && !requested) {
    return { error: "Producer must not be empty", status: 400 };
  }
  if (role === "Producer") {
    const clientNumber = user.clientNumber?.trim();
    if (!clientNumber) return { error: "No client number found", status: 403 };
    if (requested && requested !== clientNumber) {
      return { error: "Producer access denied", status: 403 };
    }
    return { clientNumber };
  }
  return { clientNumber: requested || null };
}
