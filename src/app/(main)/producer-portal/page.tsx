
import { headers } from "next/headers";
import { auth } from "@/auth";
import type { JourneyBin, PalletJourney } from "@/lib/types";
import ProducerPortalClient from "./client";

async function getReportData<T>(
    path: string, season: string, producer: string, label: string,
): Promise<{ data: T[]; error: string | null }> {
    try {
        const headersList = await headers();
        const cookieHeader = headersList.get("cookie") || "";
        const baseUrl = process.env.AUTH_URL || "http://localhost:3000";

        const seasonQuery = `?${new URLSearchParams({ season, producer })}`;
        const res = await fetch(`${baseUrl}${path}${seasonQuery}`, {
            headers: { cookie: cookieHeader },
            cache: "no-store",
        });

        if (!res.ok) {
            console.error(`Failed to fetch ${label}:`, await res.text());
            return { data: [], error: `Unable to load ${label} data. Please try again.` };
        }

        const json = await res.json();
        if (!Array.isArray(json.data)) {
            throw new Error(`Unexpected ${label} response`);
        }
        return { data: json.data, error: null };
    } catch (err) {
        console.error(`Error fetching ${label}:`, err);
        return { data: [], error: `Unable to load ${label} data. Please try again.` };
    }
}

export default async function ProducerPortalPage({
    searchParams,
}: {
    searchParams: Promise<{ season?: string | string[]; producer?: string | string[] }>;
}) {
    const { season: seasonParam, producer: producerParam } = await searchParams;
    const season = Array.isArray(seasonParam) ? seasonParam[0] : seasonParam;
    const session = await auth();
    const role = session?.user?.userType;
    const requestedProducer = Array.isArray(producerParam) ? producerParam[0] : producerParam;
    const producer = role === "Producer"
        ? session?.user?.clientNumber?.trim()
        : role === "Admin" || role === "Employee" ? requestedProducer?.trim() : undefined;
    const [binResult, palletResult] = season && producer
        ? await Promise.all([
            getReportData<JourneyBin>("/api/bin-register", season, producer, "bin"),
            getReportData<PalletJourney>("/api/pallet-journey", season, producer, "pallet"),
        ])
        : [{ data: [], error: null }, { data: [], error: null }];

  return (
    <div className="space-y-4">
        <div 
            className="absolute top-0 right-0 w-1/2 h-full bg-no-repeat bg-cover bg-center"
            style={{
                backgroundImage: "url('/Producer Portal-background.jpg')",
                clipPath: 'ellipse(100% 100% at 100% 50%)',
                zIndex: 0,
                filter: 'blur(1px)',
                maskImage: 'radial-gradient(circle at center, black 0%, transparent 98%)',
                WebkitMaskImage: 'radial-gradient(circle at center, black 0%, transparent 98%)',
            }}
        />
        <div className="relative z-10 space-y-4">
            <div>
                <h1 className="font-headline text-3xl font-bold">Producer Portal</h1>
                <p className="text-muted-foreground">
                Track your produce from farm to destination.
                </p>
            </div>
            <ProducerPortalClient
                journeyBins={binResult.data}
                binError={binResult.error}
                palletJourney={palletResult.data}
                palletError={palletResult.error}
                season={season}
                selectedProducer={producer}
            />
        </div>
    </div>
  );
}
