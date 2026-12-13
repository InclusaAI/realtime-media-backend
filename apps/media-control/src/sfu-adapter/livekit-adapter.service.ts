import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccessToken,
  EgressClient,
  EncodedFileOutput,
  EncodedFileType,
  EncodingOptions,
  RoomServiceClient,
  StreamOutput,
  StreamProtocol,
  TrackType,
} from 'livekit-server-sdk';
import { randomUUID } from 'crypto';
import {
  DiscoveredTrack,
  IssueRoomTokenParams,
  IssuedRoomToken,
  SfuAdapter,
  TrackInfo,
} from './interfaces/sfu-adapter.interface';
import { grantsForRole } from './interfaces/participant-role';

@Injectable()
export class LiveKitAdapterService implements SfuAdapter, OnModuleDestroy {
  private readonly logger = new Logger(LiveKitAdapterService.name);
  private readonly roomService: RoomServiceClient;
  private readonly egressClient: EgressClient;
  private readonly serverUrl: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor(private readonly configService: ConfigService) {
    this.serverUrl =
      this.configService.get<string>('LIVEKIT_SERVER_URL') ||
      'http://localhost:7880';
    this.apiKey = this.configService.get<string>('LIVEKIT_API_KEY') || '';
    this.apiSecret = this.configService.get<string>('LIVEKIT_API_SECRET') || '';

    if (!this.apiKey || !this.apiSecret) {
      this.logger.warn(
        'LiveKit API key or secret not configured. SFU operations will fail.',
      );
    }

    this.roomService = new RoomServiceClient(
      this.serverUrl,
      this.apiKey,
      this.apiSecret,
    );
    this.egressClient = new EgressClient(
      this.serverUrl,
      this.apiKey,
      this.apiSecret,
    );
  }

  async getRoomState(roomName: string): Promise<unknown> {
    try {
      const room = await this.roomService.listRooms([roomName]);
      return room.length > 0 ? room[0] : null;
    } catch (error) {
      this.logger.error(`Failed to get room state for ${roomName}`, error);
      throw error;
    }
  }

  /**
   * Snapshot every audio/video track published in a room, flattened across
   * participants.
   *
   * Uses the server-side Room API rather than joining as a participant — the
   * media itself is extracted by Egress, so track *metadata* is all we need,
   * and joining would mean opening a real WebRTC connection from Node.
   */
  async listTracks(roomName: string): Promise<DiscoveredTrack[]> {
    const participants = await this.roomService.listParticipants(roomName);

    const tracks: DiscoveredTrack[] = [];
    for (const participant of participants) {
      for (const track of participant.tracks) {
        // TrackType is AUDIO = 0 / VIDEO = 1. Anything else (e.g. screen-share
        // variants are still VIDEO) is not media we route.
        if (track.type !== TrackType.AUDIO && track.type !== TrackType.VIDEO) {
          continue;
        }

        tracks.push({
          trackSid: track.sid,
          participantIdentity: participant.identity,
          kind: track.type === TrackType.AUDIO ? 'audio' : 'video',
        });
      }
    }

    return tracks;
  }

  /**
   * Start track egress for a specific track in a room.
   * @param roomName - the LiveKit room name
   * @param trackId - the track SID to capture
   * @param websocketUrl - optional WebSocket URL to stream audio data to.
   *                       If not provided, returns a pending status (egress not configured).
   * @returns Egress info from LiveKit, or a pending/error status object
   */
  async startEgress(
    roomName: string,
    trackId: string,
    websocketUrl?: string,
  ): Promise<unknown> {
    try {
      this.logger.log(
        `Starting egress for room ${roomName}, track ${trackId}`,
      );

      // If a WebSocket URL is provided, stream raw track data to it
      if (websocketUrl) {
        const egressInfo = await this.egressClient.startTrackEgress(
          roomName,
          websocketUrl,
          trackId,
        );
        this.logger.log(
          `Egress started for track ${trackId}: egressId=${egressInfo.egressId}`,
        );
        return {
          egressId: egressInfo.egressId,
          status: 'active',
          roomName,
          trackId,
        };
      }

      // No WebSocket URL configured — log and return pending
      this.logger.warn(
        `No WebSocket URL configured for egress. Track ${trackId} in room ${roomName} will not be captured.`,
      );
      return { status: 'pending', roomName, trackId };
    } catch (error) {
      this.logger.error(
        `Failed to start egress for room ${roomName}, track ${trackId}`,
        error,
      );
      throw error;
    }
  }

  async join(
    roomName: string,
    participantIdentity: string,
  ): Promise<{ token: string }> {
    const at = new AccessToken(this.apiKey, this.apiSecret, {
      identity: participantIdentity,
    });
    at.addGrant({ roomJoin: true, room: roomName });

    const token = await at.toJwt();
    this.logger.log(
      `Generated token for ${participantIdentity} in room ${roomName}`,
    );
    return { token };
  }

  /**
   * Issue a role-aware join token for the REST token endpoint.
   *
   * Unlike `join()` (used by the WebSocket flow), this sets explicit
   * publish/subscribe/data grants so the Studio, moderator and Public Display
   * routes each receive exactly the capabilities their role requires.
   */
  async issueRoomToken(params: IssueRoomTokenParams): Promise<IssuedRoomToken> {
    const at = new AccessToken(this.apiKey, this.apiSecret, {
      identity: params.participantIdentity,
      name: params.participantName,
      attributes: { role: params.role },
    });
    at.addGrant({
      room: params.roomName,
      ...grantsForRole(params.role),
    });

    const token = await at.toJwt();
    this.logger.log(
      `Issued ${params.role} token for ${params.participantIdentity} in room ${params.roomName}`,
    );
    return { token, livekitUrl: this.getClientUrl() };
  }

  /**
   * Client-facing SFU URL. LiveKit clients connect over WebSocket; the server
   * URL is usually configured as http(s), so translate the scheme here.
   */
  getClientUrl(): string {
    if (/^https:\/\//i.test(this.serverUrl)) {
      return this.serverUrl.replace(/^https:\/\//i, 'wss://');
    }
    if (/^http:\/\//i.test(this.serverUrl)) {
      return this.serverUrl.replace(/^http:\/\//i, 'ws://');
    }
    if (/^wss?:\/\//i.test(this.serverUrl)) {
      return this.serverUrl;
    }
    return `ws://${this.serverUrl}`;
  }

  private getRecordingEncoding(resolution: '720p' | '1080p' | '4K'): EncodingOptions {
    const dimensions: Record<'720p' | '1080p' | '4K', [number, number]> = {
      '720p': [1280, 720],
      '1080p': [1920, 1080],
      '4K': [3840, 2160],
    };
    const [width, height] = dimensions[resolution];
    return new EncodingOptions({ width, height, framerate: 30 });
  }

  /**
   * Start a room-composite cloud recording (all published tracks composited).
   * Falls back to a "pending" egress id when LiveKit is not configured so the
   * control-plane flow remains usable in local dev, mirroring `startEgress`.
   */
  async startRecording(
    roomName: string,
    resolution: '720p' | '1080p' | '4K',
    localBackup: boolean,
  ): Promise<{ egressId: string; status: string }> {
    if (!this.apiKey || !this.apiSecret) {
      const egressId = `rec_pending_${randomUUID()}`;
      this.logger.warn(
        `LiveKit credentials not configured — recording for ${roomName} is pending (${egressId}, localBackup=${localBackup})`,
      );
      return { egressId, status: 'pending' };
    }

    try {
      const outputDir =
        this.configService.get<string>('RECORDING_OUTPUT_PATH') || './recordings';
      const filename = `${roomName}-${Date.now()}.mp4`;
      const filepath = `${outputDir.replace(/\/+$/, '')}/${filename}`;
      const fileOutput = new EncodedFileOutput({
        filepath,
        fileType: EncodedFileType.MP4,
      });

      const info = await this.egressClient.startRoomCompositeEgress(
        roomName,
        { file: fileOutput },
        { encodingOptions: this.getRecordingEncoding(resolution) },
      );

      this.logger.log(
        `Recording started for room ${roomName}: egressId=${info.egressId} resolution=${resolution} localBackup=${localBackup}`,
      );
      return { egressId: info.egressId, status: 'active' };
    } catch (error) {
      this.logger.error(`Failed to start recording for room ${roomName}`, error);
      throw error;
    }
  }

  /**
   * Start an RTMP push of the room composite to a social/streaming platform.
   */
  async startRtmpEgress(
    roomName: string,
    streamUrl: string,
  ): Promise<{ egressId: string; status: string }> {
    if (!this.apiKey || !this.apiSecret) {
      const egressId = `rtmp_pending_${randomUUID()}`;
      this.logger.warn(
        `LiveKit credentials not configured — RTMP egress for ${roomName} is pending (${egressId})`,
      );
      return { egressId, status: 'pending' };
    }

    try {
      const streamOutput = new StreamOutput({
        protocol: StreamProtocol.RTMP,
        urls: [streamUrl],
      });
      const info = await this.egressClient.startRoomCompositeEgress(
        roomName,
        { stream: streamOutput },
        { encodingOptions: new EncodingOptions({ width: 1280, height: 720, framerate: 30 }) },
      );

      this.logger.log(
        `RTMP egress started for room ${roomName}: egressId=${info.egressId}`,
      );
      return { egressId: info.egressId, status: 'active' };
    } catch (error) {
      this.logger.error(`Failed to start RTMP egress for room ${roomName}`, error);
      throw error;
    }
  }

  /**
   * Stop an egress by id. Pending (synthetic) ids are a local no-op.
   */
  async stopEgressById(egressId: string): Promise<void> {
    if (!this.apiKey || !this.apiSecret) {
      this.logger.warn(
        `LiveKit credentials not configured — skipping stop for egress ${egressId}`,
      );
      return;
    }
    try {
      await this.egressClient.stopEgress(egressId);
      this.logger.log(`Stopped egress ${egressId}`);
    } catch (error) {
      this.logger.error(`Failed to stop egress ${egressId}`, error);
      throw error;
    }
  }

  async leave(roomName: string, participantIdentity: string): Promise<void> {
    try {
      await this.roomService.removeParticipant(roomName, participantIdentity);
      this.logger.log(
        `Removed ${participantIdentity} from room ${roomName}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to remove ${participantIdentity} from room ${roomName}`,
        error,
      );
      throw error;
    }
  }

  async publish(
    roomName: string,
    participantIdentity: string,
    trackInfo: TrackInfo,
  ): Promise<unknown> {
    await this.roomService.updateParticipant(
      roomName,
      participantIdentity,
      undefined,
      {
        canPublish: true,
        canSubscribe: true,
      },
    );
    this.logger.log(
      `Updated publish permissions for ${participantIdentity} in room ${roomName} (track: ${trackInfo.sid})`,
    );
    return undefined;
  }

  async subscribe(
    roomName: string,
    participantIdentity: string,
    trackId: string,
  ): Promise<unknown> {
    await this.roomService.updateParticipant(
      roomName,
      participantIdentity,
      undefined,
      {
        canPublish: true,
        canSubscribe: true,
      },
    );
    return undefined;
  }

  getWsUrl(): string {
    return this.serverUrl;
  }

  onModuleDestroy(): void {
    this.logger.log('LiveKitAdapterService shutting down');
  }
}
