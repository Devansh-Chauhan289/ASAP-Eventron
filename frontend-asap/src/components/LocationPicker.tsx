"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe2, MapPin, X } from "lucide-react";
import {
  EVENT_COUNTRIES,
  placeLabel,
  type EventPlace,
} from "@/lib/eventLocation";
import { cn } from "@/lib/utils";

/**
 * Country + city selector for event search. Shows the current choice as a pill; clicking it
 * opens a small panel (country select, city with suggestions, Apply / Anywhere).
 */
export function LocationPicker({
  place,
  onChange,
  overridden = false,
  className,
}: {
  place: EventPlace | null;
  onChange: (p: EventPlace | null) => void;
  /** True while "Near me" is active: the pill is dimmed because device location wins. */
  overridden?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState(place?.countryCode ?? "");
  const [city, setCity] = useState(place?.city ?? "");
  const root = useRef<HTMLDivElement>(null);

  // Re-seed the form from the saved choice each time the panel opens.
  useEffect(() => {
    if (!open) return;
    setCountry(place?.countryCode ?? "");
    setCity(place?.city ?? "");
  }, [open, place]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const cities = EVENT_COUNTRIES.find((c) => c.code === country)?.cities ?? [];

  const apply = () => {
    if (!country) return;
    const c = city.trim();
    onChange(c ? { countryCode: country, city: c } : { countryCode: country });
    setOpen(false);
  };

  return (
    <div ref={root} className={cn("relative", className)}>
      <div
        className={cn(
          "flex items-center rounded-full bg-white text-xs font-semibold card-shadow",
          overridden && "opacity-60",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          title={overridden ? "Using your device location — clear it to use this" : undefined}
          className={cn(
            "flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors hover:bg-primary-50",
            place ? "text-primary" : "text-ink-secondary",
          )}
        >
          {place ? <MapPin className="h-3.5 w-3.5" /> : <Globe2 className="h-3.5 w-3.5" />}
          {place ? placeLabel(place) : "Anywhere"}
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        {place && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Clear country and city"
            className="mr-1.5 rounded-full p-0.5 text-ink-secondary hover:bg-primary/10 hover:text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 z-30 mt-2 w-72 rounded-lg bg-white p-4 card-shadow">
          <p className="mb-3 text-sm font-bold text-ink-primary">Show events in</p>
          <label className="mb-1 block text-xs font-semibold text-ink-secondary">Country</label>
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setCity("");
            }}
            className="mb-3 w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary"
          >
            <option value="">Select a country</option>
            {EVENT_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="mb-1 block text-xs font-semibold text-ink-secondary">
            City <span className="font-normal">(optional)</span>
          </label>
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && apply()}
            list="event-city-options"
            disabled={!country}
            placeholder={country ? "All cities" : "Pick a country first"}
            className="w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary disabled:bg-gray-50"
          />
          <datalist id="event-city-options">
            {cities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="flex-1 rounded-md border border-gray-200 py-2 text-sm font-semibold text-ink-secondary hover:bg-gray-50"
            >
              Anywhere
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={!country}
              className="flex-1 rounded-md bg-primary py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
