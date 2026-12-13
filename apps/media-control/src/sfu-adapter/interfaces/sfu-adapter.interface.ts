/**
 * Information about a media track.
 */
export interface TrackInfo {
  /** Unique identifier for the track. */
  sid: string;
  /** The kind of track (audio or video). */
  kind: 'audio' | 'video';
  /** The source of the track (camera, microphone, screen_share, etc.). */
  source?: string;
  /** Additional metadata about the track. */
  [key: string]: unknown;
}

/**
 * A track observed in a room, flattened across participants so callers do not
 * have to walk the participant/track tree themselves.
 */
export interface DiscoveredTrack {
  /** Track SID — the key used by the Egress handlers for correlation. */
  trackSid: string;
  /** Identity of the participant publishing the track. */
  participantIdentity: string;
  kind: 'audio' | 'video';
}

import type { ParticipantRole } from './participant-role';

/** Parameters for issuing a role-aware room join token. */
export interface IssueRoomTokenParams {
  roomName: string;
  participantIdentity: string;
  participantName: string;
  role: ParticipantRole;
}

/** Result of issuing a room join token. */
export interface IssuedRoomToken {
  token: string;
  livekitUrl: string;
}

/**
 * Abstract interface for SFU (Selective Forwarding Unit) adapters.
 * Implementations include LiveKit, mediasoup, etc.
 */
export interface SfuAdapter {
  /** Generate an access token for a participant to join a room. */
  join(
    roomName: string,
    participantIdentity: string,
  ): Promise<{ token: string }>;

  /** Generate a role-aware join token with explicit publish/subscribe grants. */
  issueRoomToken(params: IssueRoomTokenParams): Promise<IssuedRoomToken>;

  /** Remove a participant from a room. */
  leave(roomName: string, participantIdentity: string): Promise<void>;

  /** Update track publishing permissions for a participant. */
  publish(
    roomName: string,
    participantIdentity: string,
    trackInfo: TrackInfo,
  ): Promise<unknown>;

  /** Update track subscription permissions for a participant. */
  subscribe(
    roomName: string,
    participantIdentity: string,
    trackId: string,
  ): Promise<unknown>;

  /** Get the current state of a room. */
  getRoomState(roomName: string): Promise<unknown>;

  /**
   * Snapshot every audio/video track currently published in a room.
   *
   * Used as the track-discovery fallback when LiveKit webhooks are not
   * configured — a poll diffed against current state yields the same
   * publish/unpublish transitions the webhook stream would deliver.
   */
  listTracks(roomName: string): Promise<DiscoveredTrack[]>;

  /**
   * Start egress (media extraction) for a specific track in a room.
   * @param roomName - LiveKit room name
   * @param trackId - track SID to capture
   * @param websocketUrl - optional WebSocket URL to stream data to
   */
  startEgress(
    roomName: string,
    trackId: string,
    websocketUrl?: string,
  ): Promise<unknown>;

  /** Get the WebSocket URL for the SFU server. */
  getWsUrl(): string;

  /** Get the client-facing WebSocket URL (ws:// or wss://) for WebRTC. */
  getClientUrl(): string;

  /** Start a cloud recording of the room. */
  startRecording(
    roomName: string,
    resolution: '720p' | '1080p' | '4K',
    localBackup: boolean,
  ): Promise<{ egressId: string; status: string }>;

  /** Start streaming the room to an external RTMP destination. */
  startRtmpEgress(
    roomName: string,
    streamUrl: string,
  ): Promise<{ egressId: string; status: string }>;

  /** Stop an egress by its LiveKit egress id (recording or RTMP). */
  stopEgressById(egressId: string): Promise<void>;
}
