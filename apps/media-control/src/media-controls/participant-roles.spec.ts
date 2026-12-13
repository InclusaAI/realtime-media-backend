import {
  PARTICIPANT_ROLE_GRANTS,
  ParticipantRole,
  grantsForRole,
} from '../sfu-adapter/interfaces/participant-role';

describe('Participant role grants', () => {
  it('lets speakers (host / co-presenter) publish and subscribe', () => {
    for (const role of [ParticipantRole.HOST, ParticipantRole.CO_PRESENTER]) {
      const grant = grantsForRole(role);
      expect(grant.roomJoin).toBe(true);
      expect(grant.canPublish).toBe(true);
      expect(grant.canSubscribe).toBe(true);
      expect(grant.canPublishData).toBe(true);
      expect(grant.hidden).toBe(false);
    }
  });

  it('gives moderators publish + data access but never roomAdmin', () => {
    const grant = grantsForRole(ParticipantRole.MODERATOR);
    expect(grant.canPublish).toBe(true);
    expect(grant.canPublishData).toBe(true);
    expect(grant.hidden).toBe(false);
    expect(grant.roomAdmin).toBeUndefined();
  });

  it('makes audience subscribe-only with raise-hand (data) access', () => {
    const grant = grantsForRole(ParticipantRole.AUDIENCE);
    expect(grant.canPublish).toBe(false);
    expect(grant.canSubscribe).toBe(true);
    expect(grant.canPublishData).toBe(true);
    expect(grant.hidden).toBe(false);
  });

  it('makes public_display a hidden, read-only subscriber', () => {
    const grant = grantsForRole(ParticipantRole.PUBLIC_DISPLAY);
    expect(grant.canPublish).toBe(false);
    expect(grant.canSubscribe).toBe(true);
    expect(grant.canPublishData).toBe(false);
    expect(grant.hidden).toBe(true);
  });

  it('covers every role in the matrix', () => {
    expect(Object.keys(PARTICIPANT_ROLE_GRANTS).sort()).toEqual(
      Object.values(ParticipantRole).sort(),
    );
  });
});
