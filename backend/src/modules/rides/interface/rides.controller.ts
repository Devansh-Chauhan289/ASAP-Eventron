import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@shared/common/decorators/public.decorator';
import { RidesService } from '../application/rides.service';
import { RideEstimateDto } from './dto/ride-estimate.dto';

@ApiTags('rides')
@Controller({ path: 'rides', version: '1' })
export class RidesController {
  constructor(private readonly rides: RidesService) {}

  @Public()
  @Post('estimates')
  @HttpCode(200)
  estimate(@Body() dto: RideEstimateDto) {
    return this.rides.estimate({
      pickup: { lat: dto.pickupLat, lng: dto.pickupLng },
      dropoff: { lat: dto.dropoffLat, lng: dto.dropoffLng },
      dropoffLabel: dto.dropoffLabel,
      countryCode: dto.countryCode,
    });
  }
}
