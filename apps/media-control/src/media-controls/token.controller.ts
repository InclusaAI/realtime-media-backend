import { Body, Controller, Param, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SessionsService } from '../sessions/sessions.service';
import { LiveKitAdapterService } from '../sfu-adapter/livekit-adapter.service';
import { IssueTokenDto } from './dto/issue-token.dto';

/**
 * REST complement to the WebSocket `join-room` token flow.
 *
 * Lets the Studio (`/live-sessions/[id]/studio`) and Public Display
 * (`/live-sessions/[id]/display`) routes fetch a token before opening WebRTC,
 * with role-specific SFU grants.
 */
@ApiTags('Media Access')
@Controller('api/sessions')
export class TokenController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly sfuAdapter: LiveKitAdapterService,
  ) {}

  @Post(':sessionId/token')
  @ApiOperation({
    summary: 'Issue a role-aware LiveKit room token',
    description:
      'Returns a LiveKit JWT, the client WebSocket URL and the room name. ' +
      'Roles map to publish/subscribe grants: host and co-presenter may publish ' +
      'camera, microphone and screen share; moderators may publish and use data ' +
      'channels for moderation; audience is subscribe-only with data access for ' +
      'raise-hand requests; public_display is a hidden, read-only subscriber.',
  })
  @ApiParam({
    name: 'sessionId',
    description: 'The media session id (also the LiveKit room name)',
    example: 'project-kickoff-meeting',
  })
  @ApiBody({ type: IssueTokenDto })
  @ApiResponse({
    status: 201,
    description: 'Token issued successfully.',
    schema: {
      example: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
        livekitUrl: 'wss://realtime-media-backend.onrender.com',
        roomName: 'project-kickoff-meeting',
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid participant or role.' })
  @ApiResponse({ status: 404, description: 'Session not found.' })
  async issueToken(
    @Param('sessionId') sessionId: string,
    @Body() dto: IssueTokenDto,
  ) {
    // Throws 404 when the session does not exist.
    await this.sessionsService.getSession(sessionId);

    const { token, livekitUrl } = await this.sfuAdapter.issueRoomToken({
      roomName: sessionId,
      participantIdentity: dto.participantIdentity,
      participantName: dto.participantName,
      role: dto.role,
    });

    return { token, livekitUrl, roomName: sessionId };
  }
}
