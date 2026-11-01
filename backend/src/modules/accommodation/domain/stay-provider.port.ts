/**
 * Stay (hotel) provider port. Phase 1 is read-only search; reserve/confirm/cancel arrive with
 * the saga's RESERVE_STAY step. Bound to LiteAPI today.
 */
export const STAY_PROVIDER_PORT = Symbol('STAY_PROVIDER_PORT');

export type StayLocation =
  | { kind: 'geo'; lat: number; lng: number; radiusM: number }
  | { kind: 'place'; countryCode: string; cityName: string };

export interface StaySearchQuery {
  location: StayLocation;
  hotelName?: string;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
  adults: number;
  childrenAges?: number[];
  currency: string;
  guestNationality: string;
  limit: number;
  offset: number;
}

/** Cheapest offer for one hotel. Prices are provider decimals; the service converts to minor units. */
export interface ProviderHotelRate {
  hotelId: string;
  offerId: string | null;
  roomName: string | null;
  boardName: string | null;
  refundable: boolean;
  total: { amount: number; currency: string } | null;
}

export interface ProviderHotel {
  id: string;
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
}

export interface StayRatesResult {
  rates: ProviderHotelRate[];
  hotels: ProviderHotel[];
  sandbox: boolean;
}

export interface StayProviderPort {
  searchRates(q: StaySearchQuery): Promise<StayRatesResult>;
  listCountries(): Promise<Array<{ code: string; name: string }>>;
  listCities(countryCode: string): Promise<string[]>;
}
