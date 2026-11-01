import { Inject, Injectable } from '@nestjs/common';
import { BusinessRuleError } from '@shared/common/errors/domain-error';
import { Money } from '@shared/money/money.vo';
import {
  ProviderHotel,
  ProviderHotelRate,
  STAY_PROVIDER_PORT,
  StayLocation,
  StayProviderPort,
} from '../domain/stay-provider.port';

export interface StaySearchInput {
  latitude?: number;
  longitude?: number;
  radius?: number;
  countryCode?: string;
  cityName?: string;
  hotelName?: string;
  checkin: string;
  checkout: string;
  adults?: number;
  childrenAges?: number[];
  currency?: string;
  guestNationality?: string;
  limit?: number;
  offset?: number;
}

export interface HotelOffer {
  hotelId: string;
  name: string;
  photo: string | null;
  address: string | null;
  city: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  stars: number | null;
  rating: number | null;
  reviewCount: number | null;
  /** Straight-line distance from the search centre; geo mode only. */
  distanceMeters: number | null;
  nights: number;
  cheapest: {
    offerId: string | null;
    roomName: string | null;
    boardName: string | null;
    refundable: boolean;
    total: { amount: number; currency: string };
    perNight: { amount: number; currency: string };
  } | null;
}

export interface StaySearchResult {
  mode: StayLocation['kind'];
  checkin: string;
  checkout: string;
  nights: number;
  data: HotelOffer[];
  sandbox: boolean;
}

const DEFAULT_RADIUS_M = 3000;
const DAY_MS = 86_400_000;
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'HUF', 'TWD']);

/**
 * Hotel search (read-only). Location precedence mirrors the UI: a hand-picked country + city
 * always wins (place mode); otherwise the caller's lat/lng + radius (venue or "near me").
 */
@Injectable()
export class AccommodationService {
  constructor(
    @Inject(STAY_PROVIDER_PORT) private readonly provider: StayProviderPort,
  ) {}

  async search(input: StaySearchInput): Promise<StaySearchResult> {
    const location = this.resolveLocation(input);
    const nights = this.nightsBetween(input.checkin, input.checkout);
    const hotelName = input.hotelName?.trim() || undefined;

    const { rates, hotels, sandbox } = await this.provider.searchRates({
      location,
      hotelName,
      checkin: input.checkin,
      checkout: input.checkout,
      adults: input.adults ?? 2,
      childrenAges: input.childrenAges,
      currency: (input.currency ?? 'USD').toUpperCase(),
      guestNationality: (input.guestNationality ?? 'US').toUpperCase(),
      limit: input.limit ?? 20,
      offset: input.offset ?? 0,
    });

    const byId = new Map(hotels.map((h) => [h.id, h]));
    let offers = rates
      .map((r) => {
        const hotel = byId.get(r.hotelId);
        return hotel ? this.toOffer(hotel, r, nights, location) : null;
      })
      .filter((o): o is HotelOffer => o !== null);

    // The provider treats hotelName loosely; never show hotels whose name doesn't match.
    if (hotelName) {
      const needle = hotelName.toLowerCase();
      offers = offers.filter((o) => o.name.toLowerCase().includes(needle));
    }

    return {
      mode: location.kind,
      checkin: input.checkin,
      checkout: input.checkout,
      nights,
      data: offers,
      sandbox,
    };
  }

  listCountries() {
    return this.provider.listCountries();
  }

  listCities(countryCode: string) {
    if (!/^[A-Za-z]{2}$/.test(countryCode ?? '')) {
      throw new BusinessRuleError('countryCode must be an ISO-2 code', [
        { field: 'countryCode', issue: 'INVALID' },
      ]);
    }
    return this.provider.listCities(countryCode);
  }

  // ── helpers ───────────────────────────────────────────────
  resolveLocation(input: StaySearchInput): StayLocation {
    const countryCode = input.countryCode?.trim().toUpperCase();
    const cityName = input.cityName?.trim();
    if (countryCode && cityName) {
      return { kind: 'place', countryCode, cityName };
    }
    if (
      typeof input.latitude === 'number' &&
      typeof input.longitude === 'number'
    ) {
      return {
        kind: 'geo',
        lat: input.latitude,
        lng: input.longitude,
        radiusM: input.radius ?? DEFAULT_RADIUS_M,
      };
    }
    throw new BusinessRuleError(
      'Provide latitude + longitude, or countryCode + cityName',
      [{ field: 'location', issue: 'LOCATION_REQUIRED' }],
    );
  }

  private nightsBetween(checkin: string, checkout: string): number {
    const inMs = Date.parse(`${checkin}T00:00:00Z`);
    const outMs = Date.parse(`${checkout}T00:00:00Z`);
    const today = new Date();
    const todayMs = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate(),
    );
    // Allow one day of slack so users ahead of UTC can still search "today".
    if (Number.isNaN(inMs) || inMs < todayMs - DAY_MS) {
      throw new BusinessRuleError('checkin must be today or later', [
        { field: 'checkin', issue: 'IN_PAST' },
      ]);
    }
    if (Number.isNaN(outMs) || outMs <= inMs) {
      throw new BusinessRuleError('checkout must be after checkin', [
        { field: 'checkout', issue: 'BEFORE_CHECKIN' },
      ]);
    }
    const nights = Math.round((outMs - inMs) / DAY_MS);
    if (nights > 30) {
      throw new BusinessRuleError('Stays are limited to 30 nights', [
        { field: 'checkout', issue: 'TOO_LONG' },
      ]);
    }
    return nights;
  }

  private toOffer(
    h: ProviderHotel,
    r: ProviderHotelRate,
    nights: number,
    location: StayLocation,
  ): HotelOffer {
    const distanceMeters =
      location.kind === 'geo' && h.lat !== null && h.lng !== null
        ? Math.round(haversineMeters(location.lat, location.lng, h.lat, h.lng))
        : null;

    let cheapest: HotelOffer['cheapest'] = null;
    if (r.total) {
      const total = toMinor(r.total.amount, r.total.currency);
      const perNight = Money.of(
        Math.round(Number(total.amount) / nights),
        total.currency,
      );
      cheapest = {
        offerId: r.offerId,
        roomName: r.roomName,
        boardName: r.boardName,
        refundable: r.refundable,
        total: total.toApi(),
        perNight: perNight.toApi(),
      };
    }

    return {
      hotelId: h.id,
      name: h.name,
      photo: h.photo,
      address: h.address,
      city: h.city,
      countryCode: h.countryCode,
      lat: h.lat,
      lng: h.lng,
      stars: h.stars,
      rating: h.rating,
      reviewCount: h.reviewCount,
      distanceMeters,
      nights,
      cheapest,
    };
  }
}

/** Provider decimals -> Money minor units (zero-decimal currencies are not scaled). */
export function toMinor(amount: number, currency: string): Money {
  const scale = ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100;
  return Money.of(Math.round(amount * scale), currency);
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
