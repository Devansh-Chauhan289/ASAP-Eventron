"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Loader2,
  MapPin,
  Ticket,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HotelSearchPanel } from "@/components/stays/HotelSearchPanel";
import { RideEstimatesPanel } from "@/components/rides/RideEstimatesPanel";
import { apiFetch, ApiClientError } from "@/lib/api";
import { formatMoney } from "@/lib/money";

interface Leg {
  id: string;
  type: string;
  sequence: number;
  status: string;
  providerRef: string | null;
  price: { amount: number; currency: string };
}

interface TripDetail {
  id: string;
  status: string;
  currency: string;
  anchor: {
    eventLegId: string | null;
    destination: { city: string; geo: { lat: number; lng: number } | null } | null;
    arriveBy: string | null;
    startsAt?: string | null;
  };
  legs: Leg[];
  payment: { captured: { amount: number; currency: string } };
  totals: { estimated: { amount: number; currency: string } };
  createdAt: string;
}

const LEG_LABEL: Record<string, string> = {
  EVENT: "Event tickets",
  TRANSPORT: "Transport",
  STAY: "Hotel",
};

function localYmd(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function TripDetailPage({ params }: { params: { id: string } }) {
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    apiFetch<TripDetail>(`/trips/${encodeURIComponent(params.id)}`)
      .then((t) => alive && setTrip(t))
      .catch((err) =>
        alive &&
        setError(err instanceof ApiClientError ? err.message : "Could not load this trip."),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [params.id]);

  const startsAt = trip?.anchor.startsAt ?? trip?.anchor.arriveBy ?? null;
  const destination = trip?.anchor.destination ?? null;

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 md:px-6">
        <Link
          href="/trips"
          className="inline-flex items-center gap-1 text-sm font-semibold text-ink-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" /> My trips
        </Link>

        {loading && (
          <div className="mt-12 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        )}

        {error && (
          <div className="mt-6 flex items-center gap-2 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4" /> {error}
          </div>
        )}

        {trip && (
          <>
            <div className="mt-4 rounded-lg bg-white p-5 card-shadow">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl font-extrabold text-ink-primary md:text-2xl">
                    Trip {trip.id.slice(0, 8).toUpperCase()}
                  </h1>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
                    {destination && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-4 w-4" /> {destination.city}
                      </span>
                    )}
                    {startsAt && (
                      <span className="flex items-center gap-1">
                        <Calendar className="h-4 w-4" />
                        {new Date(startsAt).toLocaleString("en-US", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">
                    {trip.status.replace(/_/g, " ")}
                  </span>
                  <p className="mt-2 text-lg font-extrabold text-ink-primary">
                    {formatMoney(
                      trip.payment.captured.amount > 0
                        ? trip.payment.captured
                        : trip.totals.estimated,
                    )}
                  </p>
                </div>
              </div>

              <ul className="mt-4 divide-y divide-gray-100 border-t border-gray-100">
                {[...trip.legs]
                  .sort((a, b) => a.sequence - b.sequence)
                  .map((l) => (
                    <li key={l.id} className="flex items-center justify-between py-3 text-sm">
                      <span className="flex items-center gap-2 font-medium text-ink-primary">
                        <Ticket className="h-4 w-4 text-primary" />
                        {LEG_LABEL[l.type] ?? l.type}
                        <span className="text-xs font-normal text-ink-secondary">
                          {l.status.replace(/_/g, " ").toLowerCase()}
                        </span>
                      </span>
                      <span className="font-semibold text-ink-primary">
                        {formatMoney(l.price)}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>

            <RideEstimatesPanel
              className="mt-6"
              venueGeo={destination?.geo ?? null}
              venueLabel={destination?.city ?? undefined}
            />

            <HotelSearchPanel
              className="mt-6"
              heading="Stay near your event"
              venueGeo={destination?.geo ?? null}
              venueLabel={destination?.city}
              defaultCheckin={localYmd(startsAt)}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
