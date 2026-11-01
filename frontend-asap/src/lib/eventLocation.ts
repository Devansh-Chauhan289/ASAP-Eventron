"use client";

import { useCallback, useEffect, useState } from "react";

/** Ticketmaster Discovery markets with a few well-covered cities each (city is free text too). */
export const EVENT_COUNTRIES: { code: string; name: string; cities: string[] }[] = [
  { code: "US", name: "United States", cities: ["New York", "Los Angeles", "Chicago", "Las Vegas", "Miami", "Houston", "Dallas", "Atlanta", "San Francisco", "Seattle", "Boston", "Nashville", "Phoenix", "Denver", "Philadelphia"] },
  { code: "CA", name: "Canada", cities: ["Toronto", "Vancouver", "Montreal", "Calgary", "Ottawa", "Edmonton"] },
  { code: "GB", name: "United Kingdom", cities: ["London", "Manchester", "Birmingham", "Glasgow", "Liverpool", "Leeds", "Cardiff"] },
  { code: "IE", name: "Ireland", cities: ["Dublin", "Cork", "Galway"] },
  { code: "AU", name: "Australia", cities: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide"] },
  { code: "NZ", name: "New Zealand", cities: ["Auckland", "Wellington", "Christchurch"] },
  { code: "MX", name: "Mexico", cities: ["Mexico City", "Guadalajara", "Monterrey"] },
  { code: "DE", name: "Germany", cities: ["Berlin", "Hamburg", "Munich", "Cologne", "Frankfurt"] },
  { code: "NL", name: "Netherlands", cities: ["Amsterdam", "Rotterdam", "Utrecht"] },
  { code: "BE", name: "Belgium", cities: ["Brussels", "Antwerp"] },
  { code: "ES", name: "Spain", cities: ["Madrid", "Barcelona", "Valencia"] },
  { code: "AT", name: "Austria", cities: ["Vienna"] },
  { code: "CH", name: "Switzerland", cities: ["Zurich", "Geneva"] },
  { code: "DK", name: "Denmark", cities: ["Copenhagen", "Aarhus"] },
  { code: "NO", name: "Norway", cities: ["Oslo", "Bergen"] },
  { code: "SE", name: "Sweden", cities: ["Stockholm", "Gothenburg"] },
  { code: "FI", name: "Finland", cities: ["Helsinki"] },
  { code: "PL", name: "Poland", cities: ["Warsaw", "Krakow"] },
  { code: "CZ", name: "Czech Republic", cities: ["Prague"] },
  { code: "AE", name: "United Arab Emirates", cities: ["Dubai", "Abu Dhabi"] },
  { code: "IN", name: "India", cities: ["Mumbai", "Delhi", "Bengaluru", "Hyderabad", "Chennai", "Kolkata", "Pune", "Ahmedabad", "Goa", "Jaipur"] },
  { code: "ZA", name: "South Africa", cities: ["Johannesburg", "Cape Town"] },
];

export type EventPlace = { countryCode: string; city?: string };

const KEY = "asap.eventPlace";
const CHANGED = "asap:event-place";

// Mirrors storage so the choice still works for this page when localStorage is blocked.
let memory: EventPlace | null = null;

function read(): EventPlace | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    memory = v && typeof v.countryCode === "string" ? v : null;
  } catch {
    /* keep memory */
  }
  return memory;
}

export function countryName(code: string) {
  return EVENT_COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

export function placeLabel(p: EventPlace) {
  return p.city ? `${p.city}, ${p.countryCode}` : countryName(p.countryCode);
}

/** Query params the events page understands (`?country=US&city=Chicago`). */
export function placeQuery(p: EventPlace | null): Record<string, string> {
  if (!p) return {};
  return p.city ? { country: p.countryCode, city: p.city } : { country: p.countryCode };
}

/** `/events` link carrying the chosen country/city. */
export function eventsHref(p: EventPlace | null) {
  const qs = new URLSearchParams(placeQuery(p)).toString();
  return qs ? `/events?${qs}` : "/events";
}

/**
 * The user's chosen country/city for event search. Remembered in this browser and kept in
 * sync across every component and tab that uses it.
 */
export function useEventPlace() {
  const [place, setPlaceState] = useState<EventPlace | null>(null);

  useEffect(() => {
    setPlaceState(read());
    const sync = () => setPlaceState(read());
    window.addEventListener(CHANGED, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGED, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setPlace = useCallback((p: EventPlace | null) => {
    memory = p;
    try {
      if (p) localStorage.setItem(KEY, JSON.stringify(p));
      else localStorage.removeItem(KEY);
    } catch {
      /* storage blocked: memory still holds it */
    }
    setPlaceState(p);
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  return { place, setPlace };
}
