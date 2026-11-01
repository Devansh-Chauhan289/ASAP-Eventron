import { geohash } from './ticketmaster.adapter';

describe('geohash', () => {
  it('matches known reference hashes', () => {
    // Reference values from the geohash spec / geohash.org.
    expect(geohash(57.64911, 10.40744, 11)).toBe('u4pruydqqvj');
    expect(geohash(40.7484, -73.9857, 7)).toBe('dr5ru6j');
  });
});
