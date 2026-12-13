import { Body, Controller, Delete, Param, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SessionsService } from '../sessions/sessions.service';
import { EgressControlService } from './egress-control.service';
import { StartRecordingDto } from './dto/start-recording.dto';
import { CreateRtmpEgressDto } from './dto/create-rtmp-egress.dto';

/**
 * presenter /configure, /studio and /control-room controls for cloud recording
 * and external RTMP destinations (YouTube, LinkedIn, Facebook, Twitch, custom).
 */
@ApiTags('Recording & Egress')
@Controller('api/sessions')
export class EgressControlController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly egressControlService: EgressControlService,
  ) {}

  @Post(':sessionId/recording/start')
  @ApiOperation({
    summary: 'Start cloud recording for a session',
    description:
      'Starts a LiveKit room-composite recording at the requested resolution. ' +
      'Only one recording may be active per session.',
  })
  @ApiParam({ name: 'sessionId', example: 'project-kickoff-meeting' })
  @ApiBody({ type: StartRecordingDto })
  @ApiResponse({ status: 201, description: 'Recording started.' })
  @ApiResponse({ status: 400, description: 'Invalid resolution.' })
  @ApiResponse({ status: 404, description: 'Session not found.' })
  @ApiResponse({ status: 409, description: 'A recording is already active.' })
  async startRecording(
    @Param('sessionId') sessionId: string,
    @Body() dto: StartRecordingDto,
  ) {
    await this.sessionsService.getSession(sessionId);
    return this.egressControlService.startRecording(sessionId, dto);
  }

  @Post(':sessionId/recording/stop')
  @ApiOperation({
    summary: 'Stop cloud recording for a session',
    description:
      'Stops the active recording and emits `recording.completed`, which the ' +
      'session-service consumes to update the dashboard Recent Recordings list.',
  })
  @ApiParam({ name: 'sessionId', example: 'project-kickoff-meeting' })
  @ApiResponse({ status: 201, description: 'Recording stopped and event emitted.' })
  @ApiResponse({ status: 404, description: 'Session or active recording not found.' })
  async stopRecording(@Param('sessionId') sessionId: string) {
    await this.sessionsService.getSession(sessionId);
    return this.egressControlService.stopRecording(sessionId);
  }

  @Post(':sessionId/egress/rtmp')
  @ApiOperation({
    summary: 'Start an external RTMP stream destination',
    description:
      'Pushes the room composite to an external RTMP ingest URL. The stream key ' +
      'is combined with the base URL server-side and never returned.',
  })
  @ApiParam({ name: 'sessionId', example: 'project-kickoff-meeting' })
  @ApiBody({ type: CreateRtmpEgressDto })
  @ApiResponse({ status: 201, description: 'RTMP egress started.' })
  @ApiResponse({ status: 400, description: 'Invalid platform, URL or stream key.' })
  @ApiResponse({ status: 404, description: 'Session not found.' })
  async startRtmp(
    @Param('sessionId') sessionId: string,
    @Body() dto: CreateRtmpEgressDto,
  ) {
    await this.sessionsService.getSession(sessionId);
    return this.egressControlService.startRtmp(sessionId, dto);
  }

  @Delete(':sessionId/egress/rtmp/:egressId')
  @ApiOperation({
    summary: 'Stop an external RTMP stream destination',
    description: 'Stops the given RTMP egress for the session.',
  })
  @ApiParam({ name: 'sessionId', example: 'project-kickoff-meeting' })
  @ApiParam({ name: 'egressId', example: 'EG_ABC123' })
  @ApiResponse({ status: 200, description: 'RTMP egress stopped.' })
  @ApiResponse({ status: 404, description: 'RTMP egress not found for session.' })
  async stopRtmp(
    @Param('sessionId') sessionId: string,
    @Param('egressId') egressId: string,
  ) {
    await this.sessionsService.getSession(sessionId);
    return this.egressControlService.stopRtmp(sessionId, egressId);
  }
}
