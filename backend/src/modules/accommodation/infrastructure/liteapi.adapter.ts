import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '@shared/config/config.module';
import { assertNotInTransaction } from '@shared/prisma/tx-context';
import {
  BusinessRuleError,
  ProviderUnavailableError,
} from '@shared/common/errors/domain-error';
import { CircuitBreaker } from '@modules/provider-integration/infrastructure/circuit-breaker';
import {
  ProviderHotel,
  ProviderHotelRate,
  StayProviderPort,
  StayRatesResult,
  StaySearchQuery,
} from '../domain/stay-provider.port';

const PROVIDER = 'LITEAPI';
const REFERENCE_TTL_MS = 24 * 60 * 60_000;

/**
 * LiteAPI adapter (https://docs.liteapi.travel). Read-only: POST /hotels/rates for live rates
 * plus the /data reference lists. Same resilience shape as the Ticketmaster adapter — circuit
 * breaker, AbortController timeout, 5xx/429/network -> ProviderUnavailableError.
 */
@Injectable()
export class LiteApiAdapter implements StayProviderPort {
  private readonly logger = new Logger(LiteApiAdapter.name);
  private readonly timeoutMs = 15_000;
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  constructor(
    private readonly config: AppConfig,
    private readonly breaker: CircuitBreaker,
  ) {}

  async searchRates(q: StaySearchQuery): Promise<StayRatesResult> {
    assertNotInTransaction('LiteApi.searchRates');
    const body: Record<string, unknown> = {
      checkin: q.checkin,
      checkout: q.checkout,
      occupancies: [
        q.childrenAges?.length
          ? { adults: q.adults, children: q.childrenAges }
          : { adults: q.adults },
      ],
      currency: q.currency,
      guestNationality: q.guestNationality,
      includeHotelData: true,
      maxRatesPerHotel: 1,
      sort: [{ field: 'price', direction: 'ascending' }],
      limit: q.limit,
      offset: q.offset,
      timeout: 8,
    };
    if (q.location.kind === 'geo') {
      body.latitude = q.location.lat;
      body.longitude = q.location.lng;
      body.radius = q.location.radiusM;
    } else {
      body.countryCode = q.location.countryCode;
      body.cityName = q.location.cityName;
    }
    if (q.hotelName) body.hotelName = q.hotelName;

    const json = await this.breaker.run(PROVIDER, () =>
      this.request('POST', '/hotels/rates', body),
    );
    const data = (json?.data ?? []) as LaRateHotel[];
    const hotels = (json?.hotels ?? []) as LaHotel[];
    return {
      rates: data.map((d) => this.normalizeRate(d)),
      hotels: hotels.map((h) => this.normalizeHotel(h)),
      sandbox: Boolean(json?.sandbox),
    };
  }

  async listCountries(): Promise<Array<{ code: string; name: string }>> {
    return this.cached('countries', async () => {
      const json = await this.breaker.run(PROVIDER, () =>
        this.request('GET', '/data/countries'),
      );
      return ((json?.data ?? []) as Array<{ code: string; name: string }>)
        .filter((c) => c.code && c.name)
        .sort((a, b) => a.name.localeCompare(b.name));
    });
  }

  async listCities(countryCode: string): Promise<string[]> {
    const code = countryCode.toUpperCase();
    return this.cached(`cities:${code}`, async () => {
      const json = await this.breaker.run(PROVIDER, () =>
        this.request(
          'GET',
          `/data/cities?countryCode=${encodeURIComponent(code)}`,
        ),
      );
      const names = ((json?.data ?? []) as Array<{ city?: string }>)
        .map((c) => c.city?.trim())
        .filter((c): c is string => Boolean(c));
      return [...new Set(names)].sort((a, b) => a.localeCompare(b));
    });
  }

  // ── helpers ───────────────────────────────────────────────
  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < REFERENCE_TTL_MS) return hit.value as T;
    const value = await load();
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  // External JSON is intentionally untyped at the boundary; normalize*() maps it to port types.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async request(method: 'GET' | 'POST', path: string, body?: object): Promise<any> {
    const { apiKey, baseUrl } = this.config.liteapi;
    if (!apiKey) {
      this.logger.warn('LITEAPI_API_KEY is not set — hotel search disabled');
      throw new ProviderUnavailableError('liteapi');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          'X-API-Key': apiKey,
          accept: 'application/json',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (res.status >= 500 || res.status === 429 || res.status === 401) {
        this.logger.warn(`LiteAPI unavailable: HTTP ${res.status} ${method} ${path}`);
        throw new ProviderUnavailableError('liteapi');
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message: string =
          json?.error?.message ?? json?.error?.description ?? `HTTP ${res.status}`;
        // LiteAPI answers "no availability" as an error; treat it as an empty result.
        if (/no availability|not found/i.test(message)) return { data: [], hotels: [] };
        this.logger.warn(`LiteAPI ${res.status} ${method} ${path}: ${message}`);
        throw new BusinessRuleError(`Hotel search rejected: ${message}`);
      }
      return json;
    } catch (err) {
      if (err instanceof ProviderUnavailableError || err instanceof BusinessRuleError) {
        throw err;
      }
      this.logger.warn(
        `LiteAPI unavailable: ${controller.signal.aborted ? `timeout after ${this.timeoutMs}ms` : String(err)}`,
      );
      throw new ProviderUnavailableError('liteapi');
    } finally {
      clearTimeout(timer);
    }
  }

  private normalizeRate(d: LaRateHotel): ProviderHotelRate {
    const room = d.roomTypes?.[0];
    const rate = room?.rates?.[0];
    const total =
      room?.offerRetailRate ?? rate?.retailRate?.total?.[0] ?? null;
    return {
      hotelId: d.hotelId,
      offerId: room?.offerId ?? null,
      roomName: room?.name ?? rate?.name ?? null,
      boardName: rate?.boardName ?? null,
      refundable: rate?.cancellationPolicies?.refundableTag === 'RFN',
      total:
        total && typeof total.amount === 'number' && total.currency
          ? { amount: total.amount, currency: total.currency }
          : null,
    };
  }

  private normalizeHotel(h: LaHotel): ProviderHotel {
    const num = (v: unknown) =>
      v === null || v === undefined || v === '' || Number.isNaN(Number(v))
        ? null
        : Number(v);
    return {
      id: h.id,
      name: h.name,
      photo: h.main_photo || h.thumbnail || null,
      address: h.address ?? null,
      city: h.city_name ?? h.city ?? null,
      countryCode: (h.country_code ?? h.country)?.toUpperCase() ?? null,
      lat: num(h.latitude),
      lng: num(h.longitude),
      stars: num(h.stars),
      rating: num(h.rating),
      reviewCount: num(h.review_count),
    };
  }
}

// ── Minimal LiteAPI response shapes (only what we read) ──
interface LaPrice {
  amount: number;
  currency: string;
}

interface LaRateHotel {
  hotelId: string;
  roomTypes?: Array<{
    offerId?: string;
    name?: string;
    offerRetailRate?: LaPrice;
    rates?: Array<{
      name?: string;
      boardName?: string;
      retailRate?: { total?: LaPrice[] };
      cancellationPolicies?: { refundableTag?: 'RFN' | 'NRFN' };
    }>;
  }>;
}

interface LaHotel {
  id: string;
  name: string;
  main_photo?: string;
  thumbnail?: string;
  address?: string;
  city_name?: string;
  city?: string;
  country_code?: string;
  country?: string;
  latitude?: number | string;
  longitude?: number | string;
  stars?: number | string;
  rating?: number | string;
  review_count?: number | string;
}
