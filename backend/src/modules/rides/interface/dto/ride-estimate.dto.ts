import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsLatitude, IsLongitude, IsOptional, IsString, Length, MaxLength } from 'class-validator';

/** Ride estimates from a pickup point (usually the user's device location) to the venue. */
export class RideEstimateDto {
  @ApiProperty({ example: 19.076 })
  @IsLatitude()
  pickupLat!: number;

  @ApiProperty({ example: 72.8777 })
  @IsLongitude()
  pickupLng!: number;

  @ApiProperty({ example: 19.0176 })
  @IsLatitude()
  dropoffLat!: number;

  @ApiProperty({ example: 72.8562 })
  @IsLongitude()
  dropoffLng!: number;

  @ApiPropertyOptional({ example: 'Jio World Garden' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  dropoffLabel?: string;

  @ApiPropertyOptional({ description: 'ISO-2; inferred from the pickup point when omitted', example: 'IN' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  countryCode?: string;
}
