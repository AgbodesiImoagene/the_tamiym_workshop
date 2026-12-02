import { ApiProperty } from '@nestjs/swagger';

export class GeoStateResponseDto {
  @ApiProperty({ example: 'LA', description: 'State code used in addresses' })
  code!: string;

  @ApiProperty({ example: 'Lagos' })
  name!: string;

  @ApiProperty({
    example: true,
    description:
      'True when an active shipping zone with an active rate delivers to this state, or to one of its LGAs (TTW-301). Zones that depend on the city or the postal code are not counted: the quote stays the authority.',
  })
  deliverable!: boolean;
}

export class GeoLgaResponseDto {
  @ApiProperty({ description: 'LGA id to send as `lgaId` on an address' })
  id!: string;

  @ApiProperty({ example: 'Ikeja' })
  name!: string;

  @ApiProperty({
    example: true,
    description:
      'True when an active shipping zone with an active rate delivers to this LGA, or to its whole state (TTW-301).',
  })
  deliverable!: boolean;
}
