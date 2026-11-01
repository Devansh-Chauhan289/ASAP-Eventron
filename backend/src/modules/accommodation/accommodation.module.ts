import { Module } from '@nestjs/common';
import { AccommodationController } from './interface/accommodation.controller';
import { AccommodationService } from './application/accommodation.service';
import { LiteApiAdapter } from './infrastructure/liteapi.adapter';
import { STAY_PROVIDER_PORT } from './domain/stay-provider.port';

/**
 * Accommodation (read-only hotel search). Binds the stay port to LiteAPI; the CircuitBreaker
 * comes from the global Provider Integration module. Booking stays (saga RESERVE_STAY) is Phase 2.
 */
@Module({
  controllers: [AccommodationController],
  providers: [
    AccommodationService,
    LiteApiAdapter,
    { provide: STAY_PROVIDER_PORT, useExisting: LiteApiAdapter },
  ],
})
export class AccommodationModule {}
