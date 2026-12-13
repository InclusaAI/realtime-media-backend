import { NotFoundException } from '@nestjs/common';
import { TokenController } from './token.controller';
import { ParticipantRole } from '../sfu-adapter/interfaces/participant-role';
import { IssueTokenDto } from './dto/issue-token.dto';

describe('TokenController', () => {
  const sessionsService = { getSession: jest.fn() };
  const sfuAdapter = { issueRoomToken: jest.fn() };
  let controller: TokenController;

  beforeEach(() => {
    jest.clearAllMocks();
    sessionsService.getSession.mockResolvedValue({ id: 'session-1' });
    sfuAdapter.issueRoomToken.mockResolvedValue({
      token: 'jwt-token',
      livekitUrl: 'wss://livekit.example.com',
    });
    controller = new TokenController(
      sessionsService as never,
      sfuAdapter as never,
    );
  });

  const body: IssueTokenDto = {
    participantIdentity: 'user-123',
    participantName: 'Ada Lovelace',
    role: ParticipantRole.PUBLIC_DISPLAY,
  };

  it('returns token, livekitUrl and roomName', async () => {
    const result = await controller.issueToken('session-1', body);

    expect(result).toEqual({
      token: 'jwt-token',
      livekitUrl: 'wss://livekit.example.com',
      roomName: 'session-1',
    });
    expect(sfuAdapter.issueRoomToken).toHaveBeenCalledWith({
      roomName: 'session-1',
      participantIdentity: 'user-123',
      participantName: 'Ada Lovelace',
      role: ParticipantRole.PUBLIC_DISPLAY,
    });
  });

  it('checks the session exists before issuing a token', async () => {
    await controller.issueToken('session-1', body);
    expect(sessionsService.getSession).toHaveBeenCalledWith('session-1');
  });

  it('propagates a 404 when the session does not exist', async () => {
    sessionsService.getSession.mockRejectedValue(
      new NotFoundException('Session with ID "missing" not found.'),
    );

    await expect(controller.issueToken('missing', body)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(sfuAdapter.issueRoomToken).not.toHaveBeenCalled();
  });
});
