import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { CacheService, cacheKey } from '@shared/cache/cache.service';
import {
  EVENT_PROVIDER_PORT,
  EventProviderPort,
  EventSearchPage,
  EventSearchQuery,
  NormalizedEvent,
} from '@modules/provider-integration/domain/event-provider.port';

const SEARCH_POLICY = { freshMs: 60_000, staleMs: 15 * 60_000 };
const EVENT_POLICY = {
  freshMs: 5 * 60_000,
  staleMs: 60 * 60_000,
  jitter: true,
  cacheIf: (v: unknown) => v !== null, // don't pin a not-found
};

/**
 * Discovery (supporting, read-only). Proxies the provider ACL for event search/detail and
 * builds anchor-driven recommendations. Availability-tolerant: it must never block or mutate
 * bookings (Section 1.5). Phase-1 returns transport/stay placeholders; Phase 2 wires real
 * Amadeus/Booking.com offers (Section 18.4).
 *
 * Reads are cached in Redis (Section 10.3) with stale-while-revalidate, so a slow or failing
 * Ticketmaster call doesn't surface as an error when a recent copy exists. The booking path
 * (TicketmasterAdapter.reserve) calls the provider directly and never reads this cache.
 */
@Injectable()
export class DiscoveryService {
  constructor(
    @Inject(EVENT_PROVIDER_PORT)
    private readonly provider: EventProviderPort,
    private readonly cache: CacheService,
  ) {}

  search(query: EventSearchQuery): Promise<EventSearchPage> {
    const key = cacheKey('events', 'search', hashQuery(query));
    return this.cache.getOrLoad(key, SEARCH_POLICY, () =>
      this.provider.search(query),
    );
  }

  getEvent(externalId: string): Promise<NormalizedEvent | null> {
    // Synthetic TEST/FAIL ids are generated locally (relative dates) — nothing to cache.
    if (/^(TEST|FAIL)/.test(externalId)) return this.provider.getEvent(externalId);
    return this.cache.getOrLoad(cacheKey('event', externalId), EVENT_POLICY, () =>
      this.provider.getEvent(externalId),
    );
  }

  async recommendTrip(eventId: string): Promise<{
    anchor: {
      eventId: string;
      destination: { city: string | null; geo: { lat: number; lng: number } | null };
      arriveBy: string | null;
    };
    transport: unknown[];
    stays: unknown[];
  }> {
    const event = await this.getEvent(eventId);
    return {
      anchor: {
        eventId,
        destination: {
          city: event?.venue.city ?? null,
          geo:
            event?.venue.lat != null && event?.venue.lng != null
              ? { lat: event.venue.lat, lng: event.venue.lng }
              : null,
        },
        arriveBy: event?.startsAt ?? null,
      },
      // Phase 2: Amadeus transport offers + Booking.com stays orchestrated around the anchor.
      transport: [],
      stays: [],
    };
  }
}

/**
 * Canonical form of a search so equivalent queries share one cache key (Section 10.2):
 * trimmed/lower-cased text, sorted categories, and "near me" rounded to ~1 km.
 */
function hashQuery(q: EventSearchQuery): string {
  const canonical = {
    q: q.q?.trim().toLowerCase() || null,
    city: q.city?.trim().toLowerCase() || null,
    from: q.from ?? null,
    to: q.to ?? null,
    categories: [...(q.categories ?? [])].sort(),
    sort: q.sort ?? 'relevance',
    near: q.near
      ? {
          lat: Number(q.near.lat.toFixed(2)),
          lng: Number(q.near.lng.toFixed(2)),
          radiusKm: Math.round(q.near.radiusKm),
        }
      : null,
    limit: q.limit,
    page: q.page ?? 0,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
