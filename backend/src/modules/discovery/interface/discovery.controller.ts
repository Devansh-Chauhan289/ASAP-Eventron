import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DiscoveryService } from '../application/discovery.service';
import { Public } from '@shared/common/decorators/public.decorator';
import {
  EventCategory,
  EventSort,
} from '@modules/provider-integration/domain/event-provider.port';

const CATEGORIES: EventCategory[] = ['music', 'sports', 'arts', 'misc'];

@ApiTags('discovery')
@Controller({ version: '1' })
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Public()
  @Get('events/search')
  async search(
    @Query('q') q?: string,
    @Query('city') cityRaw?: string,
    @Query('country') countryRaw?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
    @Query('category') categoryRaw?: string,
    @Query('sort') sortRaw?: string,
    @Query('lat') latRaw?: string,
    @Query('lng') lngRaw?: string,
    @Query('radius') radiusRaw?: string,
  ) {
    const limit = Math.min(Math.max(Number(limitRaw) || 20, 1), 50);
    // The cursor is opaque to clients; today it is the provider page number.
    const page = Math.max(Number.parseInt(cursor ?? '', 10) || 0, 0);
    const categories = (categoryRaw ?? '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter((c): c is EventCategory => CATEGORIES.includes(c as EventCategory));
    const city = cityRaw?.trim() || undefined;
    // ISO-2 country code; anything else is ignored rather than sent to the provider.
    const countryCode = /^[A-Za-z]{2}$/.test(countryRaw?.trim() ?? '')
      ? countryRaw!.trim().toUpperCase()
      : undefined;
    const sort: EventSort = sortRaw === 'date' ? 'date' : 'relevance';
    // Optional "near me": lat + lng (+ radius km, default 50, max 500). Ignored unless both valid.
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    const near =
      latRaw && lngRaw && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
        ? {
            lat,
            lng,
            radiusKm: Math.min(Math.max(Number(radiusRaw) || 50, 1), 500),
          }
        : undefined;
    const { events, nextPage } = await this.discovery.search({
      q,
      city,
      countryCode,
      from,
      to,
      categories,
      sort,
      near,
      limit,
      page,
    });
    return {
      data: events.map((e) => ({
        id: e.externalId,
        provider: e.provider,
        externalId: e.externalId,
        title: e.title,
        category: e.category,
        venue: e.venue,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        priceFrom: e.priceFrom,
        imageUrl: e.imageUrl,
        availability: e.availability,
        dates: e.dates,
      })),
      pageInfo: {
        nextCursor: nextPage === null ? null : String(nextPage),
        hasMore: nextPage !== null,
      },
    };
  }

  @Public()
  @Get('events/:externalId')
  async getEvent(@Param('externalId') externalId: string) {
    return this.discovery.getEvent(externalId);
  }

  @Get('recommendations/trip')
  recommend(@Query('eventId') eventId: string) {
    return this.discovery.recommendTrip(eventId);
  }
}
