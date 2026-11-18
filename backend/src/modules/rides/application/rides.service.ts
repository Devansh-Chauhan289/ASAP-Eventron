import { Inject, Injectable } from '@nestjs/common';
import { BusinessRuleError } from '@shared/common/errors/domain-error';
import { Money } from '@shared/money/money.vo';
import {
  ProviderRideOption,
  RIDE_PROVIDER_PORT,
  RideEstimateQuery,
  RideProviderPort,
} from '../domain/ride-provider.port';
import { haversineMeters } from '../infrastructure/mock-ride.adapter';

/** Rides are for getting to the venue, not intercity travel. */
const MAX_STRAIGHT_LINE_M = 300_000;

export interface RideOffer {
  provider: string;
  product: string;
  category: ProviderRideOption['category'];
  capacity: number;
  etaMinutes: number;
  surge: number;
  price: { low: { amount: number; currency: string }; high: { amount: number; currency: string } };
  deepLink: string;
}

@Injectable()
export class RidesService {
  constructor(@Inject(RIDE_PROVIDER_PORT) private readonly provider: RideProviderPort) {}

  async estimate(q: RideEstimateQuery) {
    const straight = haversineMeters(q.pickup, q.dropoff);
    if (straight < 100) {
      throw new BusinessRuleError('You are already at the venue.');
    }
    if (straight > MAX_STRAIGHT_LINE_M) {
      throw new BusinessRuleError(
        'This venue is too far for a ride — look at flights or trains instead.',
      );
    }
    const res = await this.provider.estimate(q);
    const toMinor = (n: number, c: string) => Money.of(Math.round(n * 100), c).toApi();
    const data: RideOffer[] = res.options
      .map((o) => ({
        provider: o.provider,
        product: o.product,
        category: o.category,
        capacity: o.capacity,
        etaMinutes: o.etaMinutes,
        surge: o.surge,
        price: { low: toMinor(o.priceLow, o.currency), high: toMinor(o.priceHigh, o.currency) },
        deepLink: o.deepLink,
      }))
      .sort((a, b) => a.price.low.amount - b.price.low.amount);
    return { market: res.market, route: res.route, data, sandbox: res.sandbox };
  }
}
