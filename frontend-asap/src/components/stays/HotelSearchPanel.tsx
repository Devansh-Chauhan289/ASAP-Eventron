"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BedDouble,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { HotelCard } from "@/components/HotelCard";
import { api, ApiClientError } from "@/lib/api";
import { useGeolocation } from "@/lib/useGeolocation";
import { cn } from "@/lib/utils";
import type { HotelOffer, StaySearchBody } from "@/lib/types";

type Geo = { lat: number; lng: number };

/** The user's own explicit choice; always beats the venue default. */
type Picked =
  | { kind: "place"; countryCode: string; cityName: string }
  | { kind: "nearMe"; lat: number; lng: number };

type Active = Picked | ({ kind: "venue" } & Geo);

const RADII = [1000, 3000, 5000, 10000];
const PAGE_SIZE = 24;

function toYmd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return toYmd(new Date(y, m - 1, d + days));
}

export function HotelSearchPanel({
  venueGeo = null,
  venueLabel,
  defaultCheckin,
  defaultGuests = 2,
  heading = "Hotels nearby",
  className,
}: {
  venueGeo?: Geo | null;
  venueLabel?: string;
  /** YYYY-MM-DD; past or missing dates fall back to today. */
  defaultCheckin?: string;
  defaultGuests?: number;
  heading?: string;
  className?: string;
}) {
  const today = toYmd(new Date());
  const initialCheckin =
    defaultCheckin && defaultCheckin >= today ? defaultCheckin : today;

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [radius, setRadius] = useState(3000);
  const [checkin, setCheckin] = useState(initialCheckin);
  const [checkout, setCheckout] = useState(addDays(initialCheckin, 1));
  const [adults, setAdults] = useState(Math.min(Math.max(defaultGuests, 1), 8));

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [countries, setCountries] = useState<Array<{ code: string; name: string }>>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [draftCountry, setDraftCountry] = useState("");
  const [draftCity, setDraftCity] = useState("");
  const [refLoading, setRefLoading] = useState(false);

  const [hotels, setHotels] = useState<HotelOffer[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const geo = useGeolocation();

  // Keep the default check-in in sync when the parent changes it (e.g. date picker on the event).
  useEffect(() => {
    if (!defaultCheckin || defaultCheckin < today) return;
    setCheckin(defaultCheckin);
    setCheckout(addDays(defaultCheckin, 1));
  }, [defaultCheckin, today]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const venueLat = venueGeo?.lat;
  const venueLng = venueGeo?.lng;
  const active: Active | null = useMemo(
    () =>
      picked ??
      (venueLat !== undefined && venueLng !== undefined
        ? { kind: "venue", lat: venueLat, lng: venueLng }
        : null),
    [picked, venueLat, venueLng],
  );

  // Reset paging whenever the search inputs change.
  useEffect(() => {
    setOffset(0);
  }, [active, debouncedQuery, radius, checkin, checkout, adults]);

  useEffect(() => {
    if (!active) {
      setHotels([]);
      setHasMore(false);
      return;
    }
    const id = ++reqId.current;
    const controller = new AbortController();
    const body: StaySearchBody = {
      checkin,
      checkout,
      adults,
      hotelName: debouncedQuery || undefined,
      limit: PAGE_SIZE,
      offset,
      ...(active.kind === "place"
        ? { countryCode: active.countryCode, cityName: active.cityName }
        : { latitude: active.lat, longitude: active.lng, radius }),
    };
    setLoading(true);
    setError(null);
    api
      .searchStays(body, controller.signal)
      .then((res) => {
        if (id !== reqId.current) return;
        setHotels((prev) => (offset === 0 ? res.data : [...prev, ...res.data]));
        setHasMore(res.data.length >= PAGE_SIZE);
      })
      .catch((err) => {
        if (id !== reqId.current || controller.signal.aborted) return;
        if (offset === 0) setHotels([]);
        setError(
          err instanceof ApiClientError && err.status === 503
            ? "Hotel search is unavailable right now. Please try again shortly."
            : err instanceof ApiClientError
              ? err.message
              : "Couldn't load hotels.",
        );
      })
      .finally(() => {
        if (id === reqId.current) setLoading(false);
      });
    return () => controller.abort();
  }, [active, debouncedQuery, radius, checkin, checkout, adults, offset]);

  // Countries load lazily the first time the filter panel opens.
  useEffect(() => {
    if (!filtersOpen || countries.length) return;
    setRefLoading(true);
    api
      .listStayCountries()
      .then((r) => setCountries(r.data))
      .catch(() => setError("Couldn't load countries."))
      .finally(() => setRefLoading(false));
  }, [filtersOpen, countries.length]);

  useEffect(() => {
    setDraftCity("");
    setCities([]);
    if (!draftCountry) return;
    setRefLoading(true);
    api
      .listStayCities(draftCountry)
      .then((r) => setCities(r.data))
      .catch(() => setError("Couldn't load cities."))
      .finally(() => setRefLoading(false));
  }, [draftCountry]);

  const applyPlace = () => {
    if (!draftCountry || !draftCity) return;
    setPicked({ kind: "place", countryCode: draftCountry, cityName: draftCity });
    setFiltersOpen(false);
  };

  const useMyLocation = async () => {
    const coords = await geo.request();
    if (coords) setPicked({ kind: "nearMe", ...coords });
  };

  const onCheckin = (v: string) => {
    if (!v) return;
    setCheckin(v);
    if (checkout <= v) setCheckout(addDays(v, 1));
  };

  const chip =
    active?.kind === "place"
      ? `${active.cityName}, ${active.countryCode}`
      : active?.kind === "nearMe"
        ? "Near you"
        : active?.kind === "venue"
          ? `Near ${venueLabel ?? "the venue"}`
          : null;

  return (
    <section className={cn("rounded-lg bg-white p-5 card-shadow", className)}>
      <div className="flex items-center gap-2">
        <BedDouble className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-bold text-ink-primary">{heading}</h2>
      </div>

      {/* Search bar + near-me + filters */}
      <div className="mt-4 flex gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-md border border-gray-200 px-3 py-2.5 focus-within:border-primary">
          <Search className="h-4 w-4 shrink-0 text-ink-secondary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              active ? "Search hotels by name in this area…" : "Search hotels by name…"
            }
            className="w-full bg-transparent text-sm outline-none placeholder:text-ink-secondary"
          />
          <button
            type="button"
            onClick={useMyLocation}
            disabled={geo.status === "prompting"}
            title="Find hotels near my location"
            aria-label="Use my location"
            className={cn(
              "shrink-0 rounded-full p-1 transition-colors hover:bg-primary-50",
              active?.kind === "nearMe" ? "text-primary" : "text-ink-secondary",
            )}
          >
            {geo.status === "prompting" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LocateFixed className="h-4 w-4" />
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((o) => !o)}
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-3 text-sm font-semibold transition-colors",
            filtersOpen || active?.kind === "place"
              ? "border-primary bg-primary-50 text-primary"
              : "border-gray-200 text-ink-secondary hover:border-primary",
          )}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">Filters</span>
        </button>
      </div>

      {geo.message && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {geo.message}
        </p>
      )}

      {/* Country + City filter */}
      {filtersOpen && (
        <div className="mt-3 grid gap-2 rounded-md bg-bg p-3 sm:grid-cols-[1fr_1fr_auto]">
          <select
            value={draftCountry}
            onChange={(e) => setDraftCountry(e.target.value)}
            className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Country…</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={draftCity}
            onChange={(e) => setDraftCity(e.target.value)}
            disabled={!draftCountry || !cities.length}
            className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm disabled:opacity-60"
          >
            <option value="">{draftCountry && refLoading ? "Loading…" : "City…"}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={applyPlace}
            disabled={!draftCountry || !draftCity}
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-600 disabled:opacity-50"
          >
            Apply
          </button>
        </div>
      )}

      {/* Dates, guests, radius */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1.5 rounded-md border border-gray-200 px-2.5 py-1.5">
          <span className="text-xs text-ink-secondary">In</span>
          <input
            type="date"
            value={checkin}
            min={today}
            onChange={(e) => onCheckin(e.target.value)}
            className="bg-transparent text-sm outline-none"
          />
        </label>
        <label className="flex items-center gap-1.5 rounded-md border border-gray-200 px-2.5 py-1.5">
          <span className="text-xs text-ink-secondary">Out</span>
          <input
            type="date"
            value={checkout}
            min={addDays(checkin, 1)}
            onChange={(e) => e.target.value && setCheckout(e.target.value)}
            className="bg-transparent text-sm outline-none"
          />
        </label>
        <div className="flex items-center gap-2 rounded-md border border-gray-200 px-2.5 py-1.5">
          <button
            type="button"
            aria-label="Fewer guests"
            onClick={() => setAdults((a) => Math.max(1, a - 1))}
            className="text-ink-secondary hover:text-primary"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[60px] text-center">
            {adults} guest{adults === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            aria-label="More guests"
            onClick={() => setAdults((a) => Math.min(8, a + 1))}
            className="text-ink-secondary hover:text-primary"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        {active && active.kind !== "place" && (
          <div className="flex gap-1">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadius(r)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs font-semibold transition-colors",
                  radius === r
                    ? "bg-primary text-white"
                    : "bg-gray-100 text-ink-secondary hover:bg-primary-50",
                )}
              >
                {r / 1000} km
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active location source */}
      {chip && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span className="flex items-center gap-1 rounded-full bg-primary-50 px-2.5 py-1 font-semibold text-primary">
            <MapPin className="h-3.5 w-3.5" />
            {chip}
            {picked && (
              <button
                type="button"
                onClick={() => setPicked(null)}
                aria-label="Clear location"
                className="ml-0.5 rounded-full hover:bg-primary/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
          {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
        </div>
      )}

      {/* Results */}
      <div className="mt-4">
        {!active ? (
          <div className="rounded-md border border-dashed border-gray-200 py-10 text-center text-sm text-ink-secondary">
            <MapPin className="mx-auto mb-2 h-6 w-6 text-gray-300" />
            Pick a country &amp; city in <b>Filters</b>, or tap{" "}
            <LocateFixed className="inline h-3.5 w-3.5" /> to use your location.
          </div>
        ) : error ? (
          <div className="flex items-center gap-2 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        ) : loading && hotels.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-72 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
        ) : hotels.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-secondary">
            No hotels with availability for these dates
            {debouncedQuery ? ` matching “${debouncedQuery}”` : ""}.
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {hotels.map((h) => (
                <HotelCard key={h.hotelId} hotel={h} />
              ))}
            </div>
            {hasMore && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setOffset((o) => o + PAGE_SIZE)}
                  disabled={loading}
                  className="rounded-md border border-gray-200 px-5 py-2 text-sm font-semibold text-ink-primary hover:border-primary disabled:opacity-60"
                >
                  {loading ? "Loading…" : "Show more hotels"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
