export const RIDE_PROVIDER_PORT = Symbol('RIDE_PROVIDER_PORT');

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface RideEstimateQuery {
  pickup: GeoPoint;
  dropoff: GeoPoint;
  dropoffLabel?: string;
  /** ISO-2; when absent the provider infers the market from the pickup point. */
  countryCode?: string;
}

export type RideCategory = 'bike' | 'auto' | 'economy' | 'comfort' | 'xl' | 'premium' | 'taxi';

export interface ProviderRideOption {
  provider: string; // e.g. "Uber", "Ola", "Rapido"
  product: string; // e.g. "Uber Go", "Rapido Bike"
  category: RideCategory;
  capacity: number;
  etaMinutes: number; // driver arrival
  /** Decimal amounts in `currency` (converted to minor units by the service). */
  priceLow: number;
  priceHigh: number;
  currency: string;
  surge: number; // 1 = no surge
  deepLink: string; // opens the provider's app/site with pickup + dropoff where supported
}

export interface RideRoute {
  distanceMeters: number;
  durationSeconds: number;
  /** "osrm" = real road route; "straight-line" = estimated from distance when routing failed. */
  source: 'osrm' | 'straight-line';
}

export interface RideEstimateResult {
  market: string; // country code the fares were priced for
  route: RideRoute;
  options: ProviderRideOption[];
  /** True while estimates come from the built-in test provider, not a live ride API. */
  sandbox: boolean;
}

/** Ride-hailing estimates. Today: a test adapter; later Uber Guest Rides / Yandex Go, etc. */
export interface RideProviderPort {
  estimate(query: RideEstimateQuery): Promise<RideEstimateResult>;
}
