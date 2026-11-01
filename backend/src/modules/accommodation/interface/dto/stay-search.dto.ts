import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Hotel search. Location: countryCode + cityName (place mode) takes precedence; otherwise
 * latitude + longitude (+ radius) around the venue or the user's device location.
 */
export class StaySearchDto {
  @ApiPropertyOptional({ example: 34.043 })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: -118.267 })
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ description: 'Meters', default: 3000 })
  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(20000)
  radius?: number;

  @ApiPropertyOptional({ example: 'US' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  countryCode?: string;

  @ApiPropertyOptional({ example: 'Los Angeles' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cityName?: string;

  @ApiPropertyOptional({ description: 'Filter by hotel name within the location' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  hotelName?: string;

  @ApiProperty({ example: '2026-11-20' })
  @Matches(YMD, { message: '$property must be YYYY-MM-DD' })
  checkin!: string;

  @ApiProperty({ example: '2026-11-21' })
  @Matches(YMD, { message: '$property must be YYYY-MM-DD' })
  checkout!: string;

  @ApiPropertyOptional({ default: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(8)
  adults?: number;

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(17, { each: true })
  childrenAges?: number[];

  @ApiPropertyOptional({ default: 'USD' })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @ApiPropertyOptional({ default: 'US' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  guestNationality?: string;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  offset?: number;
}
