import { BusinessRuleError } from '@shared/common/errors/domain-error';
import { RidesService } from './rides.service';
import { MockRideAdapter, inferMarket, resolveMarket } from '../infrastructure/mock-ride.adapter';

const MUMBAI = { lat: 19.076, lng: 72.8777 };
const MUMBAI_VENUE = { lat: 19.0176, lng: 72.8562 };

describe('RidesService', () => {
  let adapter: MockRideAdapter;
  let service: RidesService;

  beforeEach(() => {
    adapter = new MockRideAdapter();
    // Keep tests offline: force the straight-line fallback.
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
    service = new RidesService(adapter);
  });

  afterEach(() => jest.restoreAllMocks());

  it('prices an Indian trip in INR with Ola, Uber and Rapido, cheapest first', async () => {
    const res = await service.estimate({ pickup: MUMBAI, dropoff: MUMBAI_VENUE, dropoffLabel: 'Venue' });
    expect(res.market).toBe('IN');
    expect(res.sandbox).toBe(true);
    expect(res.route.source).toBe('straight-line');
    const providers = new Set(res.data.map((o) => o.provider));
    expect(providers).toEqual(new Set(['Ola', 'Uber', 'Rapido']));
    expect(res.data.every((o) => o.price.low.currency === 'INR')).toBe(true);
    const lows = res.data.map((o) => o.price.low.amount);
    expect(lows).toEqual([...lows].sort((a, b) => a - b));
    expect(res.data[0]!.category).toBe('bike');
    for (const o of res.data) expect(o.price.high.amount).toBeGreaterThan(o.price.low.amount);
  });

  it('builds Uber deep links with pickup and dropoff', async () => {
    const res = await service.estimate({ pickup: MUMBAI, dropoff: MUMBAI_VENUE });
    const uber = res.data.find((o) => o.provider === 'Uber')!;
    const url = new URL(uber.deepLink);
    expect(url.host).toBe('m.uber.com');
    expect(url.searchParams.get('dropoff[latitude]')).toBe(String(MUMBAI_VENUE.lat));
  });

  it('is stable for the same route within the same time window', async () => {
    const a = await service.estimate({ pickup: MUMBAI, dropoff: MUMBAI_VENUE });
    const b = await service.estimate({ pickup: MUMBAI, dropoff: MUMBAI_VENUE });
    expect(a.data).toEqual(b.data);
  });

  it('rejects trips that are too short or too far', async () => {
    await expect(service.estimate({ pickup: MUMBAI, dropoff: MUMBAI })).rejects.toBeInstanceOf(BusinessRuleError);
    await expect(
      service.estimate({ pickup: MUMBAI, dropoff: { lat: 28.6139, lng: 77.209 } }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it('infers markets from coordinates and honours an explicit country', () => {
    expect(inferMarket({ lat: 40.7484, lng: -73.9857 })).toBe('US');
    expect(inferMarket({ lat: 43.6532, lng: -79.3832 })).toBe('CA');
    expect(inferMarket({ lat: 51.5072, lng: -0.1276 })).toBe('GB');
    expect(inferMarket({ lat: 1.3521, lng: 103.8198 })).toBe('SG');
    expect(inferMarket({ lat: 25.2048, lng: 55.2708 })).toBe('AE');
    expect(inferMarket({ lat: 52.52, lng: 13.405 })).toBe('EU');
    expect(resolveMarket('fr', MUMBAI)).toBe('EU');
    expect(resolveMarket('US', MUMBAI)).toBe('US');
  });
});
