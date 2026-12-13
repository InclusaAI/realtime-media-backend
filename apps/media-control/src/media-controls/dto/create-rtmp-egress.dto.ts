import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString, IsUrl } from 'class-validator';

export enum RtmpPlatform {
  YOUTUBE = 'youtube',
  LINKEDIN = 'linkedin',
  FACEBOOK = 'facebook',
  TWITCH = 'twitch',
  CUSTOM = 'custom',
}

/**
 * Body of `POST /api/sessions/{sessionId}/egress/rtmp`.
 *
 * The stream key is combined with the destination URL to form the complete
 * RTMP pushes URL, and is never returned in API responses.
 */
export class CreateRtmpEgressDto {
  @ApiProperty({
    description: 'Destination platform (informational; drives UI labels).',
    enum: RtmpPlatform,
    example: RtmpPlatform.YOUTUBE,
  })
  @IsEnum(RtmpPlatform)
  platform: RtmpPlatform;

  @ApiProperty({
    description: 'Base RTMP ingest URL, without the stream key.',
    example: 'rtmp://a.rtmp.youtube.com/live2',
  })
  @IsString()
  @IsNotEmpty()
  @IsUrl({ require_tld: false, protocols: ['rtmp', 'rtmps'] })
  rtmpUrl: string;

  @ApiProperty({
    description: 'Platform-provided stream key.',
    example: 'abcd-1234-wxyz-5678',
  })
  @IsString()
  @IsNotEmpty()
  streamKey: string;
}
