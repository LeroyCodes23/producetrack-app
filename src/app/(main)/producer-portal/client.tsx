
'use client';

import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import type { JourneyBin, PalletJourney } from "@/lib/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  Box,
  Package,
  BarChart3,
  Boxes,
  Search,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import VarietyPerformanceChart from "./variety-performance-chart";
import BinDetailDrawer from "./bin-detail-drawer";

interface ProducerPortalClientProps {
  journeyBins: JourneyBin[];
  binError: string | null;
  palletJourney: PalletJourney[];
  palletError: string | null;
  season?: string;
  selectedProducer?: string;
}

interface SensusOrchardRow {
  Orchard?: string;
  PUC?: string;
  Released?: number;
}

export default function ProducerPortalClient({ journeyBins, binError, palletJourney, palletError, season, selectedProducer }: ProducerPortalClientProps) {
  const { data: session, status } = useSession();
  const role = session?.user?.userType;
  const canChooseProducer = role === 'Admin' || role === 'Employee';
  const [sensusData, setSensusData] = useState<SensusOrchardRow[]>([]);
  const [sensusLoading, setSensusLoading] = useState(true);
  const [sensusError, setSensusError] = useState<string | null>(null);
  const [sensusContext, setSensusContext] = useState<string | null>(null);
  const [sensusRetry, setSensusRetry] = useState(0);

  useEffect(() => {
    if (!selectedProducer || !season) return;
    let cancelled = false;
    const context = JSON.stringify([season, selectedProducer]);
    const loadSensus = async () => {
      setSensusLoading(true);
      setSensusError(null);
      try {
        const url = `/api/sensus-data?${new URLSearchParams({ season, producer: selectedProducer })}`;
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Request failed with status ${response.status}`);

        const json = await response.json();
        if (!Array.isArray(json.data)) throw new Error('Unexpected Sensus response');
        if (!cancelled) {
          setSensusData(json.data);
          setSensusContext(context);
        }
      } catch (error) {
        console.error('Failed to fetch sensus data:', error);
        if (!cancelled) {
          setSensusError('Unable to load orchard summaries.');
          setSensusContext(context);
        }
      } finally {
        if (!cancelled) setSensusLoading(false);
      }
    };

    loadSensus();
    return () => {
      cancelled = true;
    };
  }, [selectedProducer, season, sensusRetry]);

  const orchardStats = useMemo(() => {
    if (!sensusData || sensusData.length === 0) {
      return { totalOrchards: 0, releasedOrchards: 0, missingIdentity: false };
    }

    const allOrchards = new Set<string>();
    const releasedOrchards = new Set<string>();
    let missingIdentity = false;

    for (const row of sensusData) {
      const orchard = row.Orchard?.trim();
      const puc = row.PUC?.trim();
      if (!orchard || !puc) {
        missingIdentity = true;
        continue;
      }
      const key = JSON.stringify([puc, orchard]);
      allOrchards.add(key);
      if (row.Released === 1) {
        releasedOrchards.add(key);
      }
    }

    return {
      totalOrchards: allOrchards.size,
      releasedOrchards: releasedOrchards.size,
      missingIdentity,
    };
  }, [sensusData]);

  const [binSearchTerm, setBinSearchTerm] = useState("");
  const [seasons, setSeasons] = useState<string[]>([]);
  const [seasonsLoading, setSeasonsLoading] = useState(true);
  const [seasonsError, setSeasonsError] = useState<string | null>(null);
  const [seasonsRetry, setSeasonsRetry] = useState(0);
  const [producers, setProducers] = useState<{ value: string; label: string }[]>([]);
  const [producersLoading, setProducersLoading] = useState(true);
  const [producersError, setProducersError] = useState<string | null>(null);
  const [producersRetry, setProducersRetry] = useState(0);
  const [selection, setSelection] = useState<{ row: JourneyBin; season: string; producer: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedSeason = season ?? "";
  const selectedRow = selection?.season === selectedSeason && selection.producer === selectedProducer ? selection.row : null;
  const context = JSON.stringify([season, selectedProducer]);

  const normalizedBinSearchTerm = binSearchTerm.trim().toLowerCase();
  const filteredJourneyBins = journeyBins.filter((bin) =>
    [bin.Orchard, bin.Cultivar, bin.PACKHOUSE, bin.Variety].some((value) =>
      value.toLowerCase().includes(normalizedBinSearchTerm)
    )
  );

  useEffect(() => {
    let cancelled = false;
    const loadSeasons = async () => {
      setSeasonsLoading(true);
      setSeasonsError(null);
      try {
        const response = await fetch('/api/seasons', { cache: 'no-store' });
        if (!response.ok) throw new Error(`Request failed with status ${response.status}`);

        const json = await response.json();
        if (!Array.isArray(json.data) || !json.data.every((value: unknown) => typeof value === 'string')) {
          throw new Error('Unexpected seasons response');
        }
        if (cancelled) return;
        setSeasons(json.data);
      } catch (error) {
        console.error('Failed to fetch seasons:', error);
        if (!cancelled) setSeasonsError('Unable to load seasons.');
      } finally {
        if (!cancelled) setSeasonsLoading(false);
      }
    };

    loadSeasons();
    return () => { cancelled = true; };
  }, [seasonsRetry]);

  useEffect(() => {
    if (!canChooseProducer) return;
    let cancelled = false;
    const loadProducers = async () => {
      setProducersLoading(true);
      setProducersError(null);
      try {
        const response = await fetch('/api/producer-options', { cache: 'no-store' });
        if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
        const json: unknown = await response.json();
        if (typeof json !== 'object' || json === null || !('data' in json) || !Array.isArray(json.data)
          || !json.data.every((item: unknown) => typeof item === 'object' && item !== null
            && 'value' in item && typeof item.value === 'string' && item.value.length > 0
            && 'label' in item && typeof item.label === 'string')) {
          throw new Error('Unexpected producer options response');
        }
        if (!cancelled) setProducers(json.data);
      } catch (error) {
        console.error('Failed to fetch producers:', error);
        if (!cancelled) setProducersError('Unable to load producers.');
      } finally {
        if (!cancelled) setProducersLoading(false);
      }
    };
    void loadProducers();
    return () => { cancelled = true; };
  }, [canChooseProducer, producersRetry]);

  useEffect(() => {
    if (status !== 'authenticated' || seasonsLoading || (canChooseProducer && producersLoading)) return;
    const params = new URLSearchParams(searchParams.toString());
    let changed = false;
    if (!season && !seasonsError && seasons.length > 0) {
      params.set('season', seasons[0]);
      changed = true;
    }
    if (canChooseProducer && !selectedProducer && !producersError && producers.length > 0) {
      params.set('producer', producers[0].value);
      changed = true;
    }
    if (changed) startTransition(() => router.replace(`${pathname}?${params.toString()}`));
  }, [status, seasonsLoading, seasonsError, canChooseProducer, producersLoading, producersError,
      searchParams, season, seasons, selectedProducer, producers, router, pathname]);

  const handleSeasonChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('season', value);
    setSelection(null);
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  };

  const handleProducerChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('producer', value);
    setSelection(null);
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  };

  const contextLoading = isPending || status === 'loading'
    || (!season && (seasonsLoading || (!seasonsError && seasons.length > 0)))
    || (canChooseProducer && !selectedProducer && (producersLoading || (!producersError && producers.length > 0)));

  return (
    <Tabs defaultValue="dashboard" className="w-full space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="portal-season" className="text-sm font-medium">Season</label>
          <Select value={selectedSeason} onValueChange={handleSeasonChange} disabled={seasonsLoading || isPending || seasons.length === 0}>
            <SelectTrigger id="portal-season" className="w-[180px] bg-background">
              <SelectValue placeholder={seasonsLoading ? "Loading seasons..." : "Select season"} />
            </SelectTrigger>
            <SelectContent>
              {season && !seasons.includes(season) && <SelectItem value={season}>{season}</SelectItem>}
              {seasons.map((availableSeason) => (
                <SelectItem key={availableSeason} value={availableSeason}>{availableSeason}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canChooseProducer && (
          <div className="space-y-1">
            <label htmlFor="portal-producer" className="text-sm font-medium">Producer</label>
            <Select value={selectedProducer ?? ""} onValueChange={handleProducerChange} disabled={producersLoading || isPending || producers.length === 0}>
              <SelectTrigger id="portal-producer" className="w-[240px] bg-background">
                <SelectValue placeholder={producersLoading ? "Loading producers..." : "Select producer"} />
              </SelectTrigger>
              <SelectContent>
                {selectedProducer && !producers.some((producer) => producer.value === selectedProducer) && (
                  <SelectItem value={selectedProducer}>{selectedProducer}</SelectItem>
                )}
                {producers.map((producer) => (
                  <SelectItem key={producer.value} value={producer.value}>{producer.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {seasonsError && (
          <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
            {seasonsError}
            <Button variant="outline" size="sm" onClick={() => setSeasonsRetry((value) => value + 1)}>Retry</Button>
          </div>
        )}
        {!seasonsLoading && !seasonsError && seasons.length === 0 && (
          <p className="text-sm text-muted-foreground">No seasons available.</p>
        )}
        {canChooseProducer && producersError && (
          <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
            {producersError}
            <Button variant="outline" size="sm" onClick={() => setProducersRetry((value) => value + 1)}>Retry</Button>
          </div>
        )}
        {canChooseProducer && !producersLoading && !producersError && producers.length === 0 && (
          <p className="text-sm text-muted-foreground">No producers available.</p>
        )}
        {contextLoading && (
          <p role="status" className="text-sm text-muted-foreground">Loading reporting data...</p>
        )}
      </div>
      <div className="overflow-x-auto">
        <TabsList className="grid w-full min-w-[600px] grid-cols-5 bg-secondary/50">
          <TabsTrigger value="dashboard">
            <LayoutDashboard className="mr-2 h-4 w-4" />
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="bin-journey">
            <Box className="mr-2 h-4 w-4" />
            Bin Journey
          </TabsTrigger>
          <TabsTrigger value="pallet-journey">
            <Package className="mr-2 h-4 w-4" />
            Pallet Journey
          </TabsTrigger>
          <TabsTrigger value="packout">
            <BarChart3 className="mr-2 h-4 w-4" />
            Packout
          </TabsTrigger>
          <TabsTrigger value="cartons">
            <Boxes className="mr-2 h-4 w-4" />
            Cartons
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="dashboard">
        {contextLoading ? (
          <p className="text-sm text-muted-foreground" role="status">Loading reporting data...</p>
        ) : !season || !selectedProducer ? (
          <p className="text-sm text-muted-foreground" role="status">
            {!selectedProducer && role === 'Producer' ? "Your account has no client number. Contact support." : "Select an available season and producer to view reporting data."}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardHeader><CardTitle className="text-sm font-medium">Bins Received</CardTitle></CardHeader>
                <CardContent>
                  {binError ? <p role="alert" className="text-sm text-destructive">{binError}</p> : (
                    <p className="text-2xl font-bold">{journeyBins.reduce((total, bin) => total + bin.Bins, 0).toLocaleString()}</p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm font-medium">Total Orchards</CardTitle></CardHeader>
                <CardContent>
                  {sensusLoading || sensusContext !== context ? <p role="status" className="text-sm text-muted-foreground">Loading...</p> : sensusError ? <p role="alert" className="text-sm text-destructive">{sensusError}</p> : orchardStats.missingIdentity ? (
                    <p className="text-sm text-muted-foreground">Unavailable: some records lack a PUC or orchard.</p>
                  ) : (
                    <p className="text-2xl font-bold">{orchardStats.totalOrchards.toLocaleString()}</p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm font-medium">Orchards Released</CardTitle></CardHeader>
                <CardContent>
                  {sensusLoading || sensusContext !== context ? <p role="status" className="text-sm text-muted-foreground">Loading...</p> : sensusError ? <p role="alert" className="text-sm text-destructive">{sensusError}</p> : orchardStats.missingIdentity ? (
                    <p className="text-sm text-muted-foreground">Unavailable: some records lack a PUC or orchard.</p>
                  ) : (
                    <p className="text-2xl font-bold">{orchardStats.releasedOrchards.toLocaleString()}</p>
                  )}
                </CardContent>
              </Card>
            </div>
            {sensusError && !sensusLoading && sensusContext === context && (
              <Button variant="outline" size="sm" onClick={() => setSensusRetry((value) => value + 1)}>
                Retry orchard summaries
              </Button>
            )}
            <Card>
              <CardHeader>
                <CardTitle>Production Summary</CardTitle>
                <CardDescription>Bins received by variety for the selected season (first seven varieties).</CardDescription>
              </CardHeader>
              <CardContent>
                {binError ? (
                  <div className="space-y-2">
                    <p role="alert" className="text-sm text-destructive">{binError}</p>
                    <Button variant="outline" size="sm" onClick={() => router.refresh()}>Retry</Button>
                  </div>
                ) : journeyBins.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">No bin data available for this season.</p>
                ) : (
                  <div className="h-72 w-full"><VarietyPerformanceChart data={journeyBins} /></div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </TabsContent>

      <TabsContent value="bin-journey">
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div>
                <CardTitle>Bin Journey</CardTitle>
                <CardDescription>
                  Track individual bins from the orchard to the packhouse.
                  Click a row to see its journey.
                </CardDescription>
                <div className="relative mt-4 max-w-sm">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    placeholder="Search orchard, cultivar, packhouse, or variety..."
                    className="pl-9"
                    value={binSearchTerm}
                    onChange={(event) => setBinSearchTerm(event.target.value)}
                  />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {contextLoading ? (
              <p role="status" className="py-8 text-center text-sm text-muted-foreground">Loading bin data...</p>
            ) : !season || !selectedProducer ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Select an available season and producer to view bin data.</p>
            ) : binError ? (
              <div className="space-y-2 py-8 text-center">
                <p role="alert" className="text-sm text-destructive">{binError}</p>
                <Button variant="outline" size="sm" onClick={() => router.refresh()}>Retry</Button>
              </div>
            ) : (
            <div className="overflow-y-auto h-96">
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow>
                      <TableHead>Orchard</TableHead>
                    <TableHead>Packhouse</TableHead>
                    <TableHead>Cultivar</TableHead>
                    <TableHead>Variety</TableHead>
                    <TableHead>Bins</TableHead>
                    <TableHead>Bins KG</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredJourneyBins.length > 0 ? (
                    filteredJourneyBins.map((bin, index) => (
                      <TableRow
                        key={index}
                        onClick={() => setSelection({ row: bin, season: selectedSeason, producer: selectedProducer })}
                        className="cursor-pointer hover:bg-secondary/50"
                      >
                        <TableCell>{bin.Orchard}</TableCell>
                        <TableCell>{bin.PACKHOUSE}</TableCell>
                        <TableCell>{bin.Cultivar}</TableCell>
                        <TableCell>{bin.Variety}</TableCell>
                        <TableCell>{bin.Bins}</TableCell>
                        <TableCell>{bin.BinsKG.toFixed(2)}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="h-24 text-center text-muted-foreground"
                      >
                        {journeyBins.length === 0 ? "No bin data available." : "No matching bin data available."}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="pallet-journey">
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div>
                <CardTitle>Pallet Journey</CardTitle>
                <CardDescription>
                  Up to 10 payment-linked pallets with verified producer and orchard mappings, ordered by pallet ID. This is not a complete pallet journey.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-y-auto h-96">
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead>Pallet ID</TableHead>
                    <TableHead>PUC</TableHead>
                    <TableHead>Grade</TableHead>
                    <TableHead>Target Market</TableHead>
                    <TableHead>Run No</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contextLoading || !season || !selectedProducer ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center text-muted-foreground" role="status">
                        {contextLoading ? "Loading reporting data..." : "Select an available season and producer."}
                      </TableCell>
                    </TableRow>
                  ) : palletError ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-24 text-center">
                        <p role="alert" className="text-sm text-destructive">{palletError}</p>
                        <Button variant="outline" size="sm" onClick={() => router.refresh()}>Retry</Button>
                      </TableCell>
                    </TableRow>
                  ) : palletJourney.length > 0 ? (
                    palletJourney.slice(0, 10).map((pallet, index) => (
                      <TableRow key={index}>
                        <TableCell>{pallet.Pallet_ID}</TableCell>
                        <TableCell>{pallet.PUC ?? '—'}</TableCell>
                        <TableCell>{pallet.Grade ?? '—'}</TableCell>
                        <TableCell>{pallet.TargetMarket ?? '—'}</TableCell>
                        <TableCell>{pallet['Run No'] ?? '—'}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="h-24 text-center text-muted-foreground"
                      >
                        No mapped payment-linked pallets found for this producer and season.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="packout">
        <Card>
          <CardHeader>
            <CardTitle>Packout</CardTitle>
            <CardDescription>Packout summaries will be available here in a future update.</CardDescription>
          </CardHeader>
          <CardContent><p className="text-sm text-muted-foreground">Packout reporting is not yet available.</p></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="cartons">
        <Card>
          <CardHeader>
            <CardTitle>Cartons</CardTitle>
            <CardDescription>Standard and packed carton summaries will be available here in a future update.</CardDescription>
          </CardHeader>
          <CardContent><p className="text-sm text-muted-foreground">Carton reporting is not yet available.</p></CardContent>
        </Card>
      </TabsContent>

      <BinDetailDrawer
        key={JSON.stringify([season, selectedProducer, selectedRow?.Orchard, selectedRow?.PACKHOUSE, selectedRow?.Cultivar, selectedRow?.Variety])}
        open={selectedRow !== null}
        onClose={() => setSelection(null)}
        row={selectedRow}
        season={selectedSeason ?? ''}
        producer={selectedProducer ?? ''}
        onBinClick={(binNumber) => {
          // Step 6 will implement the timeline transition
          console.log('Bin clicked:', binNumber);
        }}
      />
    </Tabs>
  );
}
