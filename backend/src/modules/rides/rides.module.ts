import { Module } from '@nestjs/common';
import { RidesController } from './interface/rides.controller';
import { RidesService } from './application/rides.service';
import { MockRideAdapter } from './infrastructure/mock-ride.adapter';
import { RIDE_PROVIDER_PORT } from './domain/ride-provider.port';

/**
 * Rides (read-only estimates for getting to the venue). Bound to a test adapter for now;
 * rebind RIDE_PROVIDER_PORT to a live ride API adapter later.
 */
@Module({
  controllers: [RidesController],
  providers: [
    RidesService,
    MockRideAdapter,
    { provide: RIDE_PROVIDER_PORT, useExisting: MockRideAdapter },
  ],
})
export class RidesModule {}
