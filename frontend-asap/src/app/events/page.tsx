"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, SlidersHorizontal, ChevronDown, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EventCard } from "@/components/EventCard";
import { FilterChips } from "@/components/FilterChips";
import { Reveal } from "@/components/Reveal";
import { NearMeBar, NearMeButton, useNearMe } from "@/components/NearMe";
import { LocationPicker } from "@/components/LocationPicker";
import { placeLabel, placeQuery, useEventPlace } from "@/lib/eventLocation";
import { events as mockEvents } from "@/lib/data";
import { api } from "@/lib/api";
import { mapApiEvent, mergeEvents, type ApiEvent } from "@/lib/map";
import type { EventItem } from "@/lib/types";

const CATEGORIES = ["All", "Concerts", "Sports", "Arts", "Festivals"];
// UI category -> backend category (Ticketmaster segment).
const CATEGORY_PARAM: Record<string, string> = {
  Concerts: "music",
  Sports: "sports",
  Arts: "arts",
  Festivals: "misc",
};
// Relevance is the backend's order; price sorts reorder what's loaded so far. (The backend
// also supports sort=date, but Ticketmaster's date order is dominated by parking passes and
// virtual add-ons, so it isn't offered here.)
const SORTS = ["Relevance", "Price: Low to High", "Price: High to Low"];
const PAGE_SIZE = 24;

export default function EventsPage() {
  const [selected, setSelected] = useState<string[]>(["All"]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(SORTS[0]);
  const nearMe = useNearMe();
  const { near, radiusKm } = nearMe;
  const { place, setPlace } = useEventPlace();
  const [urlRead, setUrlRead] = useState(false);

  const [results, setResults] = useState<EventItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const [usingFallback, setUsingFallback] = useState(false);
  const reqId = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const category = selected.includes("All")
    ? undefined
    : selected.map((c) => CATEGORY_PARAM[c]).join(",");

  const fetchPage = (pageCursor?: string) =>
    api.searchEvents({
      q: query.trim() || undefined,
      category,
      limit: PAGE_SIZE,
      cursor: pageCursor,
      lat: near?.lat,
      lng: near?.lng,
      radius: near ? radiusKm : undefined,
      // Device location wins while it's on; otherwise use the chosen country/city.
      ...(near ? {} : placeQuery(place)),
    });

  // Links from the dashboard/home carry ?country=&city=; they win over the saved choice.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const country = params.get("country")?.trim().toUpperCase();
    if (country && /^[A-Z]{2}$/.test(country)) {
      const city = params.get("city")?.trim();
      setPlace(city ? { countryCode: country, city } : { countryCode: country });
    }
    setUrlRead(true);
  }, [setPlace]);

  // Keep the address bar shareable: mirror the active country/city into the query string.
  useEffect(() => {
    if (!urlRead) return;
    const qs = new URLSearchParams(placeQuery(place)).toString();
    window.history.replaceState(null, "", qs ? `/events?${qs}` : "/events");
  }, [place, urlRead]);

  // First page: re-runs (debounced) whenever the search, category or server sort changes.
  useEffect(() => {
    if (!urlRead) return; // wait until a ?country= link has been applied
    const id = ++reqId.current;
    setLoading(true);
    setResults([]);
    setCursor(null);
    setLoadMoreFailed(false);
    const t = setTimeout(async () => {
      try {
        const res = await fetchPage();
        if (id !== reqId.current) return; // a newer query superseded this one
        setResults((res.data as ApiEvent[]).map(mapApiEvent));
        setCursor(res.pageInfo.hasMore ? res.pageInfo.nextCursor : null);
        setUsingFallback(false);
      } catch {
        if (id !== reqId.current) return;
        // Backend/Ticketmaster unreachable — fall back to local sample data.
        setResults(mockEvents);
        setUsingFallback(true);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, category, near, radiusKm, place, urlRead]);

  const loadMore = async () => {
    if (!cursor || loading || loadingMore) return;
    const id = reqId.current;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const res = await fetchPage(cursor);
      if (id !== reqId.current) return;
      setResults((prev) => mergeEvents(prev, (res.data as ApiEvent[]).map(mapApiEvent)));
      setCursor(res.pageInfo.hasMore ? res.pageInfo.nextCursor : null);
    } catch {
      if (id === reqId.current) setLoadMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  // Infinite scroll: fetch the next page as the bottom of the list nears the viewport.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || loadMoreFailed) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore();
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, loading, loadingMore, loadMoreFailed, results.length]);

  const filtered = useMemo(() => {
    let list = results.filter(
      (e) => selected.includes("All") || selected.includes(e.category),
    );
    const priceOf = (p: EventItem["price"]) => p?.amount ?? 0;
    if (sort === "Price: Low to High") {
      list = [...list].sort((a, b) => priceOf(a.price) - priceOf(b.price));
    } else if (sort === "Price: High to Low") {
      list = [...list].sort((a, b) => priceOf(b.price) - priceOf(a.price));
    }
    return list;
  }, [results, selected, sort]);

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl px-4 pt-6 md:px-6">
        <Reveal>
          <h1 className="text-2xl font-extrabold text-ink-primary md:text-3xl">
            {near ? "Events near you" : place ? `Events in ${placeLabel(place)}` : "All Events"}
          </h1>
        </Reveal>

        <Reveal delay={0.05} className="mt-4">
          <div className="flex items-center gap-3 rounded-md bg-white px-4 py-3 card-shadow">
            <Search className="h-5 w-5 text-ink-secondary" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              placeholder="Search live events (powered by Ticketmaster)…"
              className="w-full bg-transparent text-sm outline-none placeholder:text-ink-secondary"
            />
            {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
            <NearMeButton state={nearMe} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <LocationPicker
              place={place}
              overridden={!!near}
              onChange={(p) => {
                setPlace(p);
                if (p) nearMe.clear();
              }}
            />
            <NearMeBar state={nearMe} />
          </div>
        </Reveal>

        <div className="mt-6 flex gap-8">
          <aside className="hidden w-56 shrink-0 lg:block">
            <div className="sticky top-24 rounded-lg bg-white p-5 card-shadow">
              <div className="mb-4 flex items-center gap-2 font-semibold text-ink-primary">
                <SlidersHorizontal className="h-4 w-4" />
                Filters
              </div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                Category
              </p>
              <div className="flex flex-col gap-2">
                {CATEGORIES.map((cat) => {
                  const active = selected.includes(cat);
                  return (
                    <button
                      key={cat}
                      onClick={() => {
                        setSelected(
                          cat === "All"
                            ? ["All"]
                            : active
                              ? selected.filter((c) => c !== cat)
                              : [...selected.filter((c) => c !== "All"), cat],
                        );
                      }}
                      className={`rounded-md px-3 py-2 text-left text-sm transition-colors ${
                        active
                          ? "bg-primary-50 font-semibold text-primary"
                          : "text-ink-secondary hover:bg-gray-50"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <div className="min-w-0 flex-1">
            <div className="lg:hidden">
              <FilterChips
                options={CATEGORIES}
                value={selected}
                onChange={(v) => {
                  setSelected(v as string[]);
                }}
                multiSelect
              />
            </div>

            <div className="mt-4 flex items-center justify-between">
              <p className="text-sm text-ink-secondary">
                <span className="font-semibold text-ink-primary">
                  {filtered.length}
                </span>{" "}
                {cursor ? "events loaded" : "events found"}
                {usingFallback && (
                  <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                    sample data (backend unreachable)
                  </span>
                )}
              </p>
              <div className="relative">
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="appearance-none rounded-md border border-gray-200 bg-white py-2 pl-3 pr-9 text-sm font-medium text-ink-primary outline-none"
                >
                  {SORTS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary" />
              </div>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {filtered.map((e, i) => (
                <Reveal key={e.id} delay={(i % 6) * 0.05}>
                  <EventCard event={e} variant="list" />
                </Reveal>
              ))}
            </div>

            {loading && filtered.length === 0 && (
              <div className="mt-12 flex justify-center text-ink-secondary">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <div className="mt-12 text-center text-ink-secondary">
                {place && !near
                  ? `No events match your search in ${placeLabel(place)}.`
                  : "No events match your search."}
              </div>
            )}

            <div ref={sentinel} />
            {loadingMore && (
              <div className="mt-8 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            )}
            {loadMoreFailed && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={loadMore}
                  className="rounded-md border border-primary bg-white px-6 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary-50"
                >
                  Couldn&apos;t load more — retry
                </button>
              </div>
            )}
            {!loading && !cursor && !usingFallback && filtered.length > 0 && (
              <p className="mt-8 text-center text-sm text-ink-secondary">
                You&apos;ve reached the end.
              </p>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
