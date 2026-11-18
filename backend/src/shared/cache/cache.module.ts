import { Global, Module } from '@nestjs/common';
import { CacheService } from './cache.service';
import { CACHE_STORE, RedisCacheStore } from './cache.store';

@Global()
@Module({
  providers: [
    RedisCacheStore,
    { provide: CACHE_STORE, useExisting: RedisCacheStore },
    CacheService,
  ],
  exports: [CacheService],
})
export class CacheModule {}
