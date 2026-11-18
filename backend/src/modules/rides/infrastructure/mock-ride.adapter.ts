import { Injectable, Logger } from '@nestjs/common';
import {
  GeoPoint,
  ProviderRideOption,
  RideCategory,
  RideEstimateQuery,
  RideEstimateResult,
  RideProviderPort,
  RideRoute,
} from '../domain/ride-provider.port';

/** Public OSRM demo server: free, no key, fine for test traffic (not for production load). */
const OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';
const OSRM_TIMEOUT_MS = 4000;

type LinkKind = 'uber' | 'lyft' | 'ola' | 'site';

interface Product {
  provider: string;
  product: string;
  category: RideCategory;
  capacity: number;
  base: number;
  perKm: number;
  perMin: number;
  minFare: number;
  link: LinkKind;
  site?: string;
}

interface Market {
  currency: string;
  products: Product[];
}

const p = (
  provider: string,
  product: string,
  category: RideCategory,
  capacity: number,
  [base, perKm, perMin, minFare]: [number, number, number, number],
  link: LinkKind,
  site?: string,
): Product => ({ provider, product, category, capacity, base, perKm, perMin, minFare, link, site });

const UBER_GLOBAL = (cur: [number, number, number, number]) =>
  p('Uber', 'UberX', 'economy', 4, cur, 'uber');

/** Illustrative fare cards per market (base, per km, per minute, minimum), local currency. */
const MARKETS: Record<string, Market> = {
  IN: {
    currency: 'INR',
    products: [
      p('Rapido', 'Rapido Bike', 'bike', 1, [15, 6, 0.5, 25], 'site', 'https://www.rapido.bike'),
      p('Rapido', 'Rapido Auto', 'auto', 3, [25, 11, 1, 35], 'site', 'https://www.rapido.bike'),
      p('Ola', 'Ola Auto', 'auto', 3, [30, 12, 1, 40], 'ola'),
      p('Ola', 'Ola Mini', 'economy', 4, [50, 13, 1.5, 100], 'ola'),
      p('Ola', 'Ola Prime Sedan', 'comfort', 4, [60, 16, 1.5, 120], 'ola'),
      p('Uber', 'Uber Moto', 'bike', 1, [18, 6.5, 0.5, 28], 'uber'),
      p('Uber', 'Uber Go', 'economy', 4, [50, 12, 1.5, 90], 'uber'),
      p('Uber', 'Uber Premier', 'comfort', 4, [70, 17, 2, 140], 'uber'),
      p('Uber', 'Uber XL', 'xl', 6, [90, 22, 2, 180], 'uber'),
    ],
  },
  US: {
    currency: 'USD',
    products: [
      UBER_GLOBAL([2.5, 1.1, 0.35, 8]),
      p('Uber', 'Uber Comfort', 'comfort', 4, [3.5, 1.45, 0.45, 11], 'uber'),
      p('Uber', 'UberXL', 'xl', 6, [4, 1.9, 0.5, 13], 'uber'),
      p('Uber', 'Uber Black', 'premium', 4, [8, 2.8, 0.65, 25], 'uber'),
      p('Lyft', 'Lyft', 'economy', 4, [2.3, 1.05, 0.33, 7.5], 'lyft'),
      p('Lyft', 'Lyft XL', 'xl', 6, [3.8, 1.8, 0.48, 12], 'lyft'),
    ],
  },
  CA: {
    currency: 'CAD',
    products: [
      UBER_GLOBAL([2.75, 1.2, 0.35, 9]),
      p('Uber', 'UberXL', 'xl', 6, [4.5, 2, 0.5, 14], 'uber'),
      p('Lyft', 'Lyft', 'economy', 4, [2.6, 1.15, 0.33, 8.5], 'lyft'),
    ],
  },
  GB: {
    currency: 'GBP',
    products: [
      UBER_GLOBAL([2.5, 1.25, 0.2, 6]),
      p('Uber', 'Uber Exec', 'premium', 4, [5, 2.1, 0.35, 12], 'uber'),
      p('Bolt', 'Bolt', 'economy', 4, [2, 1.1, 0.18, 5], 'site', 'https://bolt.eu'),
      p('FREENOW', 'Black cab', 'taxi', 5, [3.8, 2.2, 0.3, 7], 'site', 'https://www.free-now.com'),
    ],
  },
  EU: {
    currency: 'EUR',
    products: [
      UBER_GLOBAL([2.5, 1.15, 0.25, 7]),
      p('Bolt', 'Bolt', 'economy', 4, [2, 1, 0.2, 5], 'site', 'https://bolt.eu'),
      p('Bolt', 'Bolt XL', 'xl', 6, [3, 1.5, 0.3, 8], 'site', 'https://bolt.eu'),
      p('FREENOW', 'Taxi', 'taxi', 4, [4, 2, 0.4, 8], 'site', 'https://www.free-now.com'),
    ],
  },
  AE: {
    currency: 'AED',
    products: [
      p('Careem', 'Careem Go', 'economy', 4, [12, 2.2, 0.5, 20], 'site', 'https://www.careem.com'),
      p('Careem', 'Careem Business', 'premium', 4, [20, 3.5, 0.8, 35], 'site', 'https://www.careem.com'),
      UBER_GLOBAL([12, 2.3, 0.5, 21]),
      p('Hala', 'Hala Taxi', 'taxi', 4, [12, 2, 0.5, 13], 'site', 'https://www.careem.com'),
    ],
  },
  SG: {
    currency: 'SGD',
    products: [
      p('Grab', 'JustGrab', 'economy', 4, [3, 0.7, 0.2, 8], 'site', 'https://www.grab.com'),
      p('Grab', 'GrabCar Premium', 'premium', 4, [5, 1.1, 0.3, 14], 'site', 'https://www.grab.com'),
      p('Gojek', 'GoCar', 'economy', 4, [2.8, 0.68, 0.2, 7.5], 'site', 'https://www.gojek.com'),
      p('TADA', 'TADA Car', 'economy', 4, [2.9, 0.66, 0.18, 7], 'site', 'https://tada.global'),
    ],
  },
  AU: {
    currency: 'AUD',
    products: [
      UBER_GLOBAL([2.5, 1.4, 0.4, 10]),
      p('Uber', 'UberXL', 'xl', 6, [4, 2.2, 0.55, 15], 'uber'),
      p('DiDi', 'DiDi Express', 'economy', 4, [2.4, 1.3, 0.38, 9.5], 'site', 'https://web.didiglobal.com'),
    ],
  },
  DEFAULT: {
    currency: 'USD',
    products: [
      UBER_GLOBAL([2.5, 1.1, 0.3, 7]),
      p('Bolt', 'Bolt', 'economy', 4, [2, 1, 0.25, 6], 'site', 'https://bolt.eu'),
    ],
  },
};

const EU_CODES = new Set([
  'DE', 'FR', 'NL', 'BE', 'ES', 'IT', 'PT', 'AT', 'IE', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT',
]);

/** Rough bounding boxes (smallest first) to guess a market from the pickup point. */
const BOXES: [string, number, number, number, number][] = [
  // code, minLat, maxLat, minLng, maxLng
  ['SG', 1.15, 1.48, 103.6, 104.1],
  ['AE', 22.6, 26.1, 51.5, 56.4],
  ['GB', 49.9, 58.7, -8.2, 1.8],
  ['IN', 6.5, 35.7, 68, 97.4],
  ['CA', 49, 70, -141, -52],
  ['CA', 43.4, 49, -83, -60], // Toronto–Montreal corridor
  ['US', 24.4, 49.4, -125, -66.9],
  ['AU', -43.7, -10.6, 113, 153.7],
  ['EU', 35.8, 70, -10, 31],
];

export function inferMarket(pt: GeoPoint): string {
  const hit = BOXES.find(
    ([, a, b, c, d]) => pt.lat >= a && pt.lat <= b && pt.lng >= c && pt.lng <= d,
  );
  return hit ? hit[0] : 'DEFAULT';
}

export function resolveMarket(countryCode: string | undefined, pickup: GeoPoint): string {
  const cc = countryCode?.toUpperCase();
  if (cc && MARKETS[cc]) return cc;
  if (cc && EU_CODES.has(cc)) return 'EU';
  if (cc === 'UK') return 'GB';
  return inferMarket(pickup);
}

/** Small deterministic PRNG so the same route in the same 10-minute window prices the same. */
function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function deepLink(prod: Product, q: RideEstimateQuery): string {
  const { pickup: a, dropoff: b } = q;
  switch (prod.link) {
    case 'uber': {
      const u = new URL('https://m.uber.com/ul/');
      u.searchParams.set('action', 'setPickup');
      u.searchParams.set('pickup[latitude]', String(a.lat));
      u.searchParams.set('pickup[longitude]', String(a.lng));
      u.searchParams.set('dropoff[latitude]', String(b.lat));
      u.searchParams.set('dropoff[longitude]', String(b.lng));
      if (q.dropoffLabel) u.searchParams.set('dropoff[nickname]', q.dropoffLabel);
      return u.toString();
    }
    case 'lyft': {
      const u = new URL('https://lyft.com/ride');
      u.searchParams.set('id', 'lyft');
      u.searchParams.set('pickup[latitude]', String(a.lat));
      u.searchParams.set('pickup[longitude]', String(a.lng));
      u.searchParams.set('destination[latitude]', String(b.lat));
      u.searchParams.set('destination[longitude]', String(b.lng));
      return u.toString();
    }
    case 'ola': {
      const u = new URL('https://book.olacabs.com/');
      u.searchParams.set('pickup_lat', String(a.lat));
      u.searchParams.set('pickup_lng', String(a.lng));
      u.searchParams.set('drop_lat', String(b.lat));
      u.searchParams.set('drop_lng', String(b.lng));
      return u.toString();
    }
    default:
      return prod.site ?? 'about:blank';
  }
}

const round = (n: number, currency: string) =>
  currency === 'INR' ? Math.round(n) : Math.round(n * 100) / 100;

/**
 * Test ride provider: realistic-looking fares for Uber/Ola/Rapido/Lyft/Bolt/Grab/Careem…
 * computed from a real road route (OSRM) and illustrative fare cards. Swap the port binding
 * for a live adapter (Uber Guest Rides, Yandex Go) without touching the service or UI.
 */
@Injectable()
export class MockRideAdapter implements RideProviderPort {
  private readonly logger = new Logger(MockRideAdapter.name);

  async estimate(q: RideEstimateQuery): Promise<RideEstimateResult> {
    const market = resolveMarket(q.countryCode, q.pickup);
    const { currency, products } = MARKETS[market] ?? MARKETS.DEFAULT!;
    const route = await this.route(q.pickup, q.dropoff);
    const km = route.distanceMeters / 1000;
    const min = route.durationSeconds / 60;

    const bucket = Math.floor(Date.now() / 600_000);
    const rand = seeded(
      `${q.pickup.lat.toFixed(3)},${q.pickup.lng.toFixed(3)}>${q.dropoff.lat.toFixed(3)},${q.dropoff.lng.toFixed(3)}@${bucket}`,
    );

    const options: ProviderRideOption[] = products.map((prod) => {
      // ~25% chance of surge per product, 1.1x–1.6x.
      const surge = rand() < 0.25 ? Math.round((1.1 + rand() * 0.5) * 10) / 10 : 1;
      const fare = Math.max(prod.minFare, prod.base + prod.perKm * km + prod.perMin * min) * surge;
      const etaMinutes =
        2 + Math.floor(rand() * (prod.category === 'premium' || prod.category === 'xl' ? 12 : 8));
      return {
        provider: prod.provider,
        product: prod.product,
        category: prod.category,
        capacity: prod.capacity,
        etaMinutes,
        priceLow: round(fare * 0.95, currency),
        priceHigh: round(fare * 1.15, currency),
        currency,
        surge,
        deepLink: deepLink(prod, q),
      };
    });

    return { market, route, options, sandbox: true };
  }

  private async route(a: GeoPoint, b: GeoPoint): Promise<RideRoute> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), OSRM_TIMEOUT_MS);
    try {
      const res = await fetch(
        `${OSRM_URL}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`,
        { signal: ctrl.signal, headers: { 'User-Agent': 'ASAP-Eventron/1.0 (test)' } },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          code?: string;
          routes?: { distance: number; duration: number }[];
        };
        const r = json.routes?.[0];
        if (json.code === 'Ok' && r) {
          return { distanceMeters: Math.round(r.distance), durationSeconds: Math.round(r.duration), source: 'osrm' };
        }
      }
    } catch (err) {
      this.logger.debug(`OSRM routing failed, using straight line: ${(err as Error).message}`);
    } finally {
      clearTimeout(timer);
    }
    // Fallback: roads are ~35% longer than a straight line; ~28 km/h average city speed.
    const meters = haversineMeters(a, b) * 1.35;
    return {
      distanceMeters: Math.round(meters),
      durationSeconds: Math.round((meters / 1000 / 28) * 3600),
      source: 'straight-line',
    };
  }
}
