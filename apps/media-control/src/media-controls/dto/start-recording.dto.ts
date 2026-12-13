import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export const RECORDING_RESOLUTIONS = ['720p', '1080p', '4K'] as const;
export type RecordingResolution = (typeof RECORDING_RESOLUTIONS)[number];

/**
 * Body of `POST /api/sessions/{sessionId}/recording/start`.
 */
export class StartRecordingDto {
  @ApiProperty({
    description: 'Output resolution of the cloud recording.',
    enum: RECORDING_RESOLUTIONS,
    example: '1080p',
  })
  @IsIn(RECORDING_RESOLUTIONS)
  resolution: RecordingResolution;

  @ApiProperty({
    description:
      'Keep an additional local copy of the recording. Recorded in the ' +
      'emitted recording.completed event so Session Service can surface it.',
    required: false,
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  localBackup?: boolean;
}
