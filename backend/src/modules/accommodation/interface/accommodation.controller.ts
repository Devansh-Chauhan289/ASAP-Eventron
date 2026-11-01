import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@shared/common/decorators/public.decorator';
import { AccommodationService } from '../application/accommodation.service';
import { StaySearchDto } from './dto/stay-search.dto';

@ApiTags('stays')
@Controller({ path: 'stays', version: '1' })
export class AccommodationController {
  constructor(private readonly stays: AccommodationService) {}

  @Public()
  @Post('search')
  @HttpCode(200)
  search(@Body() dto: StaySearchDto) {
    return this.stays.search(dto);
  }

  @Public()
  @Get('countries')
  async countries() {
    return { data: await this.stays.listCountries() };
  }

  @Public()
  @Get('cities')
  async cities(@Query('countryCode') countryCode: string) {
    return { data: await this.stays.listCities(countryCode) };
  }
}
