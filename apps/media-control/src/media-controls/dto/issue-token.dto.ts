import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { ParticipantRole } from '../../sfu-adapter/interfaces/participant-role';

/**
 * Body of `POST /api/sessions/{sessionId}/token`.
 *
 * The REST endpoint complements the WebSocket `join-room` flow: the Studio and
 * Public Display routes can fetch a token up front, before opening a WebRTC
 * connection, and choose the exact SFU grants their role requires.
 */
export class IssueTokenDto {
  @ApiProperty({
    description:
      'Stable participant identity. Used as the LiveKit participant identity ' +
      'and for roster/metric correlation.',
    example: 'participant-user-123',
  })
  @IsString()
  @IsNotEmpty()
  participantIdentity: string;

  @ApiProperty({
    description: 'Display name shown to other room participants.',
    example: 'Othman Imam',
  })
  @IsString()
  @IsNotEmpty()
  participantName: string;

  @ApiProperty({
    description: 'Role determining the LiveKit publish/subscribe grants.',
    enum: ParticipantRole,
    example: ParticipantRole.HOST,
  })
  @IsEnum(ParticipantRole)
  role: ParticipantRole;
}
