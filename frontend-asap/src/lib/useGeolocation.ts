"use client";

import { useCallback, useState } from "react";

export type GeoStatus = "idle" | "prompting" | "granted" | "denied" | "error";

export interface GeoState {
  status: GeoStatus;
  coords: { lat: number; lng: number } | null;
  message: string | null;
}

/**
 * On-demand browser geolocation. Nothing is requested until `request()` runs (a user click),
 * so the permission prompt only appears when the user asks for "near me". Coordinates stay in
 * memory and are only sent to our backend for the search. Requires a secure context (HTTPS or
 * localhost).
 */
export function useGeolocation() {
  const [state, setState] = useState<GeoState>({
    status: "idle",
    coords: null,
    message: null,
  });

  const request = useCallback(
    () =>
      new Promise<{ lat: number; lng: number } | null>((resolve) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          setState({
            status: "error",
            coords: null,
            message: "Your browser doesn't support location access.",
          });
          return resolve(null);
        }
        setState((s) => ({ ...s, status: "prompting", message: null }));
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const coords = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            setState({ status: "granted", coords, message: null });
            resolve(coords);
          },
          (err) => {
            const denied = err.code === err.PERMISSION_DENIED;
            setState({
              status: denied ? "denied" : "error",
              coords: null,
              message: denied
                ? "Location permission denied — enable it in your browser settings to find hotels near you."
                : "Couldn't get your location. Try again or pick a country & city.",
            });
            resolve(null);
          },
          { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
        );
      }),
    [],
  );

  return { ...state, request };
}
