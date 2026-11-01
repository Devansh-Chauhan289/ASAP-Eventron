import { BusinessRuleError } from '@shared/common/errors/domain-error';
import {
  StayProviderPort,
  StayRatesResult,
  StaySearchQuery,
} from '../domain/stay-provider.port';
import {
  AccommodationService,
  haversineMeters,
  toMinor,
} from './accommodation.service';

const ymd = (daysFromNow: number) =>
  new Date(Date.now() + daysFromNow * 86_400_000).toISOString().slice(0, 10);

const VENUE = { lat: 34.043, lng: -118.267 };

const FIXTURE: StayRatesResult = {
  sandbox: true,
  rates: [
    {
      hotelId: 'h1',
      offerId: 'off-1',
      roomName: 'King Room',
      boardName: 'Room Only',
      refundable: true,
      total: { amount: 301.5, currency: 'USD' },
    },
    {
      hotelId: 'h2',
      offerId: 'off-2',
      roomName: 'Twin',
      boardName: 'Breakfast',
      refundable: false,
      total: { amount: 180, currency: 'USD' },
    },
    // rate for a hotel missing from hotels[] is dropped
    { hotelId: 'ghost', offerId: null, roomName: null, boardName: null, refundable: false, total: null },
  ],
  hotels: [
    {
      id: 'h1', name: 'Hilton Downtown', photo: 'https://img/h1.jpg', address: '1 Main St',
      city: 'Los Angeles', countryCode: 'US', lat: 34.05, lng: -118.26, stars: 4, rating: 8.6, reviewCount: 1200,
    },
    {
      id: 'h2', name: 'Budget Inn', photo: null, address: null,
      city: 'Los Angeles', countryCode: 'US', lat: null, lng: null, stars: 2, rating: null, reviewCount: null,
    },
  ],
};

function makeService() {
  const calls: StaySearchQuery[] = [];
  const port: StayProviderPort = {
    searchRates: async (q) => {
      calls.push(q);
      return FIXTURE;
    },
    listCountries: async () => [],
    listCities: async () => [],
  };
  return { service: new AccommodationService(port), calls };
}

describe('AccommodationService', () => {
  it('searches around lat/lng and joins rates with hotel data in minor units', async () => {
    const { service, calls } = makeService();
    const res = await service.search({
      latitude: VENUE.lat,
      longitude: VENUE.lng,
      checkin: ymd(10),
      checkout: ymd(13),
    });

    expect(calls[0]!.location).toEqual({ kind: 'geo', ...VENUE, radiusM: 3000 });
    expect(res.mode).toBe('geo');
    expect(res.nights).toBe(3);
    expect(res.data.map((h) => h.hotelId)).toEqual(['h1', 'h2']);

    const h1 = res.data[0]!;
    expect(h1.cheapest?.total).toEqual({ amount: 30150, currency: 'USD' });
    expect(h1.cheapest?.perNight).toEqual({ amount: 10050, currency: 'USD' });
    expect(h1.cheapest?.refundable).toBe(true);
    expect(h1.distanceMeters).toBeGreaterThan(500);
    expect(h1.distanceMeters).toBeLessThan(1500);
    expect(res.data[1]!.distanceMeters).toBeNull();
  });

  it('prefers hand-picked country + city over coordinates', async () => {
    const { service, calls } = makeService();
    const res = await service.search({
      latitude: VENUE.lat,
      longitude: VENUE.lng,
      countryCode: 'fr',
      cityName: ' Paris ',
      checkin: ymd(10),
      checkout: ymd(11),
    });
    expect(calls[0]!.location).toEqual({ kind: 'place', countryCode: 'FR', cityName: 'Paris' });
    expect(res.mode).toBe('place');
    expect(res.data.every((h) => h.distanceMeters === null)).toBe(true);
  });

  it('filters results by hotel name, case-insensitively', async () => {
    const { service, calls } = makeService();
    const res = await service.search({
      latitude: VENUE.lat,
      longitude: VENUE.lng,
      hotelName: 'hilton',
      checkin: ymd(10),
      checkout: ymd(11),
    });
    expect(calls[0]!.hotelName).toBe('hilton');
    expect(res.data.map((h) => h.name)).toEqual(['Hilton Downtown']);
  });

  it('requires a location', async () => {
    const { service } = makeService();
    await expect(
      service.search({ countryCode: 'US', checkin: ymd(10), checkout: ymd(11) }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it('rejects past check-in and checkout before check-in', async () => {
    const { service } = makeService();
    const geo = { latitude: VENUE.lat, longitude: VENUE.lng };
    await expect(
      service.search({ ...geo, checkin: ymd(-5), checkout: ymd(-4) }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
    await expect(
      service.search({ ...geo, checkin: ymd(10), checkout: ymd(10) }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe('helpers', () => {
  it('converts provider decimals to minor units', () => {
    expect(toMinor(85.005, 'USD').toApi()).toEqual({ amount: 8501, currency: 'USD' });
    expect(toMinor(12000, 'JPY').toApi()).toEqual({ amount: 12000, currency: 'JPY' });
  });

  it('computes great-circle distance', () => {
    // ~1 degree of latitude is ~111 km
    expect(Math.round(haversineMeters(0, 0, 1, 0) / 1000)).toBe(111);
  });
});
