import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';

export class UpdateSettingDto {
  @ApiProperty({
    description:
      'Use name and tagline for branding, or enabled for registration and maintenance.',
    oneOf: [
      {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'tagline'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100 },
          tagline: { type: 'string', minLength: 1, maxLength: 250 },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['enabled'],
        properties: { enabled: { type: 'boolean' } },
      },
    ],
  })
  @IsObject()
  value!: Record<string, unknown>;
}
