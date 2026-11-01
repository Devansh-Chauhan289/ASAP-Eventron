"use client";

import { useCallback, useState } from "react";
import { AlertCircle, Loader2, LocateFixed, MapPin, X } from "lucide-react";
import { useGeolocation } from "@/lib/useGeolocation";
import { cn } from "@/lib/utils";

type Geo = { lat: number; lng: number };

/** "Near me" state for event search: device location (on click only) + radius in km. */
export function useNearMe(defaultRadiusKm = 50) {
  const geo = useGeolocation();
  const [near, setNear] = useState<Geo | null>(null);
  const [radiusKm, setRadiusKm] = useState(defaultRadiusKm);

  const request = useCallback(async () => {
    const coords = await geo.request();
    if (coords) setNear(coords);
  }, [geo]);

  return {
    near,
    radiusKm,
    setRadiusKm,
    request,
    clear: () => setNear(null),
    prompting: geo.status === "prompting",
    message: geo.message,
  };
}

export type NearMeState = ReturnType<typeof useNearMe>;

/** 📍 icon button that sits inside a search bar. */
export function NearMeButton({ state }: { state: NearMeState }) {
  return (
    <button
      type="button"
      onClick={state.request}
      disabled={state.prompting}
      title="Find events near my location"
      aria-label="Use my location"
      className={cn(
        "shrink-0 rounded-full p-1 transition-colors hover:bg-primary-50",
        state.near ? "text-primary" : "text-ink-secondary",
      )}
    >
      {state.prompting ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <LocateFixed className="h-4 w-4" />
      )}
    </button>
  );
}

/** Active "Near you" chip with radius options, plus any permission/error message. */
export function NearMeBar({
  state,
  radii = [10, 25, 50, 100],
  className,
}: {
  state: NearMeState;
  radii?: number[];
  className?: string;
}) {
  if (!state.near && !state.message) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-2 text-xs", className)}>
      {state.near && (
        <>
          <span className="flex items-center gap-1 rounded-full bg-primary-50 px-2.5 py-1 font-semibold text-primary">
            <MapPin className="h-3.5 w-3.5" />
            Near you · {state.radiusKm} km
            <button
              type="button"
              onClick={state.clear}
              aria-label="Clear location"
              className="ml-0.5 rounded-full hover:bg-primary/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
          {radii.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => state.setRadiusKm(r)}
              className={cn(
                "rounded-full px-2.5 py-1 font-semibold transition-colors",
                state.radiusKm === r
                  ? "bg-primary text-white"
                  : "bg-white text-ink-secondary card-shadow hover:bg-primary-50",
              )}
            >
              {r} km
            </button>
          ))}
        </>
      )}
      {!state.near && state.message && (
        <span className="flex items-start gap-1.5 text-amber-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {state.message}
        </span>
      )}
    </div>
  );
}
