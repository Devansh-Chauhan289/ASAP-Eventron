"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bike,
  Car,
  CarTaxiFront,
  Crown,
  ExternalLink,
  FlaskConical,
  Loader2,
  LocateFixed,
  MapPin,
  Users,
  X,
  Zap,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useGeolocation } from "@/lib/useGeolocation";
import { cn } from "@/lib/utils";
import type { RideCategory, RideEstimateResponse } from "@/lib/types";

type Geo = { lat: number; lng: number };
type Pickup = { geo: Geo; label: string };

const CATEGORY_ICON: Record<RideCategory, typeof Car> = {
  bike: Bike,
  auto: CarTaxiFront,
  economy: Car,
  comfort: Car,
  xl: Users,
  premium: Crown,
  taxi: CarTaxiFront,
};

const PROVIDER_STYLE: Record<string, string> = {
  Uber: "bg-black text-white",
  Ola: "bg-lime-400 text-black",
  Rapido: "bg-yellow-400 text-black",
  Lyft: "bg-pink-600 text-white",
  Bolt: "bg-emerald-500 text-white",
  Grab: "bg-green-600 text-white",
  Careem: "bg-green-500 text-white",
};

/** A point ~4 km north-east of the venue, for trying the panel without sharing location. */
function samplePickup(venue: Geo): Geo {
  const dLat = 0.025;
  const dLng = 0.025 / Math.cos((venue.lat * Math.PI) / 180);
  return { lat: venue.lat + dLat, lng: venue.lng + dLng };
}

function fmtDistance(m: number) {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

function fmtDuration(s: number) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * "Get to the venue": ride estimates (Uber, Ola, Rapido, Lyft, Bolt, Grab…) from the user's
 * location to the venue, each with a button that opens the ride app. Fares come from the
 * backend's test provider until a live ride API is connected.
 */
export function RideEstimatesPanel({
  venueGeo,
  venueLabel,
  heading = "Get to the venue",
  className,
}: {
  venueGeo?: Geo | null;
  venueLabel?: string;
  heading?: string;
  className?: string;
}) {
  const geo = useGeolocation();
  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [res, setRes] = useState<RideEstimateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const venueLat = venueGeo?.lat;
  const venueLng = venueGeo?.lng;

  useEffect(() => {
    if (!pickup || venueLat == null || venueLng == null) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api
      .estimateRides(
        {
          pickupLat: pickup.geo.lat,
          pickupLng: pickup.geo.lng,
          dropoffLat: venueLat,
          dropoffLng: venueLng,
          dropoffLabel: venueLabel?.slice(0, 120),
        },
        ctrl.signal,
      )
      .then(setRes)
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setRes(null);
        setError(err instanceof ApiClientError ? err.message : "Couldn't load ride estimates.");
      })
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [pickup, venueLat, venueLng, venueLabel]);

  if (venueLat == null || venueLng == null) return null;

  const useMyLocation = async () => {
    const coords = await geo.request();
    if (coords) setPickup({ geo: coords, label: "Your location" });
  };

  const geoMessage =
    geo.status === "denied"
      ? "Location permission denied — enable it in your browser, or try a sample pickup."
      : geo.status === "error"
        ? geo.message
        : null;

  return (
    <section className={cn("rounded-lg bg-white p-5 card-shadow", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink-primary">{heading}</h2>
        {res?.sandbox && (
          <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
            <FlaskConical className="h-3.5 w-3.5" /> Test fares — estimates only
          </span>
        )}
      </div>

      {/* Pickup controls */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {pickup ? (
          <span className="flex items-center gap-1.5 rounded-full bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary">
            <MapPin className="h-3.5 w-3.5" />
            From {pickup.label}
            <button
              type="button"
              onClick={() => {
                setPickup(null);
                setRes(null);
                setError(null);
              }}
              aria-label="Clear pickup"
              className="ml-0.5 rounded-full hover:bg-primary/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ) : (
          <p className="w-full text-ink-secondary">
            Compare rides to {venueLabel ?? "the venue"} from where you are.
          </p>
        )}
        <button
          type="button"
          onClick={useMyLocation}
          disabled={geo.status === "prompting"}
          className="flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-600 disabled:opacity-60"
        >
          {geo.status === "prompting" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5" />
          )}
          Use my location
        </button>
        <button
          type="button"
          onClick={() =>
            setPickup({ geo: samplePickup({ lat: venueLat, lng: venueLng }), label: "a sample point ~4 km away" })
          }
          className="rounded-md border border-gray-200 px-3.5 py-2 text-xs font-semibold text-ink-primary transition-colors hover:border-primary"
        >
          Try a sample pickup
        </button>
      </div>
      {geoMessage && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {geoMessage}
        </p>
      )}

      {/* Results */}
      {loading && (
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-md bg-gray-100" />
          ))}
        </div>
      )}

      {!loading && error && (
        <p className="mt-4 flex items-start gap-1.5 rounded-md bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      {!loading && res && (
        <>
          <p className="mt-4 text-xs text-ink-secondary">
            {fmtDistance(res.route.distanceMeters)} · about {fmtDuration(res.route.durationSeconds)} by road
            {res.route.source === "straight-line" && " (approximate)"}
          </p>
          <ul className="mt-2 divide-y divide-gray-100">
            {res.data.map((o) => {
              const Icon = CATEGORY_ICON[o.category] ?? Car;
              return (
                <li key={`${o.provider}-${o.product}`} className="flex items-center gap-3 py-3">
                  <span
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                      PROVIDER_STYLE[o.provider] ?? "bg-gray-800 text-white",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-bold text-ink-primary">
                      {o.product}
                      {o.surge > 1 && (
                        <span className="flex items-center gap-0.5 rounded-full bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-600">
                          <Zap className="h-3 w-3" /> {o.surge}x
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {o.provider} · {o.etaMinutes} min away · {o.capacity} seat{o.capacity === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-extrabold text-ink-primary">
                      {formatMoney(o.price.low)}–{formatMoney(o.price.high)}
                    </p>
                    <a
                      href={o.deepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Open {o.provider} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
