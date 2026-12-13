import type { VideoGrant } from 'livekit-server-sdk';

/**
 * Roles assigned to participants when a LiveKit room token is issued.
 *
 * These values are part of the public REST contract
 * (`POST /api/sessions/{sessionId}/token`) and are intentionally lowercase /
 * hyphenated to match the frontend role names used by the Studio and Public
 * Display routes.
 */
export enum ParticipantRole {
  HOST = 'host',
  CO_PRESENTER = 'co-presenter',
  MODERATOR = 'moderator',
  AUDIENCE = 'audience',
  PUBLIC_DISPLAY = 'public_display',
}

/** The subset of LiveKit video grants controlled by a participant role. */
export type ParticipantRoleGrant = Pick<
  VideoGrant,
  | 'canPublish'
  | 'canSubscribe'
  | 'canPublishData'
  | 'canUpdateOwnMetadata'
  | 'hidden'
>;

/**
 * Role → permission matrix for the multi-speaker stage.
 *
 * - Host / co-presenter / invited speaker: may publish camera, microphone and
 *   screen-share tracks simultaneously.
 * - Moderator: may publish (to speak) and uses data messages to exercise
 *   moderation controls (raised hands, mute requests, waiting-room admission).
 *   Room administration itself stays server-side; clients are never given
 *   `roomAdmin`.
 * - Audience: listen/watch only, but may raise a hand / request to unmute via
 *   data messages (`canPublishData`).
 * - Public display: a read-only, hidden subscriber used by a secondary screen
 *   or room PC. It receives the presenter's HD + screen-share tracks straight
 *   from the SFU and never counts toward interactive audience seat limits.
 */
export const PARTICIPANT_ROLE_GRANTS: Record<
  ParticipantRole,
  ParticipantRoleGrant
> = {
  [ParticipantRole.HOST]: {
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true,
    hidden: false,
  },
  [ParticipantRole.CO_PRESENTER]: {
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true,
    hidden: false,
  },
  [ParticipantRole.MODERATOR]: {
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true,
    hidden: false,
  },
  [ParticipantRole.AUDIENCE]: {
    canPublish: false,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: false,
    hidden: false,
  },
  [ParticipantRole.PUBLIC_DISPLAY]: {
    canPublish: false,
    canSubscribe: true,
    canPublishData: false,
    canUpdateOwnMetadata: false,
    hidden: true,
  },
};

/** Build the complete join grant for a role. */
export function grantsForRole(role: ParticipantRole): VideoGrant {
  return {
    roomJoin: true,
    ...PARTICIPANT_ROLE_GRANTS[role],
  };
}
