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
    @Query('city') city?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limitRaw?: string,
    @Query('cursor') cursor?: string,
    @Query('category') categoryRaw?: string,
    @Query('sort') sortRaw?: string,
  ) {
    const limit = Math.min(Math.max(Number(limitRaw) || 20, 1), 50);
    // The cursor is opaque to clients; today it is the provider page number.
    const page = Math.max(Number.parseInt(cursor ?? '', 10) || 0, 0);
    const categories = (categoryRaw ?? '')
      .split(',')
      .map((c) => c.trim().toLowerCase())
      .filter((c): c is EventCategory => CATEGORIES.includes(c as EventCategory));
    const sort: EventSort = sortRaw === 'date' ? 'date' : 'relevance';
    const { events, nextPage } = await this.discovery.search({
      q,
      city,
      from,
      to,
      categories,
      sort,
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
