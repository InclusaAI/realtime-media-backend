import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { LiveKitAdapterService } from '../sfu-adapter/livekit-adapter.service';
import {
  RecordingCompletedEvent,
  Topics,
  validateRecordingCompleted,
} from '../contracts/kafka-events';
import {
  RecordingResolution,
  StartRecordingDto,
} from './dto/start-recording.dto';
import { CreateRtmpEgressDto } from './dto/create-rtmp-egress.dto';

interface ActiveRecording {
  sessionId: string;
  egressId: string;
  resolution: RecordingResolution;
  localBackup: boolean;
  startedAt: Date;
  status: string;
}

interface ActiveRtmpEgress {
  sessionId: string;
  egressId: string;
  platform: string;
  rtmpUrl: string;
  startedAt: Date;
  status: string;
}

/**
 * Control plane for cloud recording and external RTMP egress.
 *
 * The heavy lifting (starting LiveKit egress) lives in the SFU adapter; this
 * service owns the media-backend view of active egresses, enforces the
 * one-recording-per-session rule, and emits `recording.completed` so the
 * session-service can update the presenter dashboard's Recent Recordings.
 */
@Injectable()
export class EgressControlService {
  private readonly logger = new Logger(EgressControlService.name);

  /** egressId -> recording */
  private readonly recordings = new Map<string, ActiveRecording>();
  /** egressId -> RTMP destination */
  private readonly rtmpEgresses = new Map<string, ActiveRtmpEgress>();

  constructor(
    private readonly sfuAdapter: LiveKitAdapterService,
    @Inject('KAFKA_SERVICE') private readonly kafkaClient: ClientKafka,
  ) {}

  // ---------------------------------------------------------------------------
  // Recording
  // ---------------------------------------------------------------------------

  async startRecording(sessionId: string, dto: StartRecordingDto) {
    const active = this.getRecordingForSession(sessionId);
    if (active) {
      throw new ConflictException(
        `A recording is already active for session "${sessionId}" (egressId: ${active.egressId}).`,
      );
    }

    const localBackup = dto.localBackup ?? false;
    const { egressId, status } = await this.sfuAdapter.startRecording(
      sessionId,
      dto.resolution,
      localBackup,
    );

    const recording: ActiveRecording = {
      sessionId,
      egressId,
      resolution: dto.resolution,
      localBackup,
      startedAt: new Date(),
      status,
    };
    this.recordings.set(egressId, recording);

    this.logger.log(
      `Recording ${egressId} started for session ${sessionId} (${dto.resolution}, localBackup=${localBackup})`,
    );

    return {
      status: 'success',
      data: {
        sessionId,
        egressId,
        egressStatus: status,
        resolution: dto.resolution,
        localBackup,
        startedAt: recording.startedAt.toISOString(),
      },
    };
  }

  async stopRecording(sessionId: string) {
    const recording = this.getRecordingForSession(sessionId);
    if (!recording) {
      throw new NotFoundException(
        `No active recording found for session "${sessionId}".`,
      );
    }

    await this.sfuAdapter.stopEgressById(recording.egressId);
    this.recordings.delete(recording.egressId);

    const completedAt = new Date();
    const event: RecordingCompletedEvent = {
      sessionId,
      egressId: recording.egressId,
      resolution: recording.resolution,
      localBackup: recording.localBackup,
      startedAt: recording.startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      durationMs: completedAt.getTime() - recording.startedAt.getTime(),
      status: 'completed',
    };
    validateRecordingCompleted(event as unknown as Record<string, unknown>);
    this.kafkaClient.emit(Topics.recordingCompleted, event);

    this.logger.log(
      `Recording ${recording.egressId} completed for session ${sessionId}`,
    );

    return {
      status: 'success',
      message: `Recording for session ${sessionId} stopped`,
      data: { sessionId, egressId: recording.egressId, ...event },
    };
  }

  // ---------------------------------------------------------------------------
  // RTMP egress
  // ---------------------------------------------------------------------------

  async startRtmp(sessionId: string, dto: CreateRtmpEgressDto) {
    // Combine base ingest URL and key; tolerate a trailing slash on the URL.
    const streamUrl = `${dto.rtmpUrl.replace(/\/+$/, '')}/${dto.streamKey}`;
    const { egressId, status } = await this.sfuAdapter.startRtmpEgress(
      sessionId,
      streamUrl,
    );

    const egress: ActiveRtmpEgress = {
      sessionId,
      egressId,
      platform: dto.platform,
      rtmpUrl: dto.rtmpUrl,
      startedAt: new Date(),
      status,
    };
    this.rtmpEgresses.set(egressId, egress);

    this.logger.log(
      `RTMP egress ${egressId} started for session ${sessionId} (platform: ${dto.platform})`,
    );

    // Never echo the stream key back to the caller.
    return {
      status: 'success',
      data: {
        sessionId,
        egressId,
        egressStatus: status,
        platform: dto.platform,
        rtmpUrl: dto.rtmpUrl,
        startedAt: egress.startedAt.toISOString(),
      },
    };
  }

  async stopRtmp(sessionId: string, egressId: string) {
    const egress = this.rtmpEgresses.get(egressId);
    if (!egress || egress.sessionId !== sessionId) {
      throw new NotFoundException(
        `RTMP egress "${egressId}" not found for session "${sessionId}".`,
      );
    }

    await this.sfuAdapter.stopEgressById(egressId);
    this.rtmpEgresses.delete(egressId);

    this.logger.log(`RTMP egress ${egressId} stopped for session ${sessionId}`);

    return {
      status: 'success',
      message: `RTMP egress ${egressId} stopped`,
      data: { sessionId, egressId, egressStatus: 'stopped' },
    };
  }

  // ---------------------------------------------------------------------------
  // Introspection helpers
  // ---------------------------------------------------------------------------

  getRecordingForSession(sessionId: string): ActiveRecording | undefined {
    for (const recording of this.recordings.values()) {
      if (recording.sessionId === sessionId) return recording;
    }
    return undefined;
  }

  getRtmpEgressesForSession(sessionId: string): ActiveRtmpEgress[] {
    return Array.from(this.rtmpEgresses.values()).filter(
      (egress) => egress.sessionId === sessionId,
    );
  }
}
