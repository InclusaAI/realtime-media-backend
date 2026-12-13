import { ConflictException, NotFoundException } from '@nestjs/common';
import { EgressControlService } from './egress-control.service';
import { RtmpPlatform } from './dto/create-rtmp-egress.dto';
import { Topics } from '../contracts/kafka-events';

describe('EgressControlService', () => {
  const sfuAdapter = {
    startRecording: jest.fn(),
    startRtmpEgress: jest.fn(),
    stopEgressById: jest.fn(),
  };
  const kafkaClient = { emit: jest.fn() };
  let service: EgressControlService;

  beforeEach(() => {
    jest.clearAllMocks();
    sfuAdapter.startRecording.mockResolvedValue({
      egressId: 'EG_REC_1',
      status: 'active',
    });
    sfuAdapter.startRtmpEgress.mockResolvedValue({
      egressId: 'EG_RTMP_1',
      status: 'active',
    });
    sfuAdapter.stopEgressById.mockResolvedValue(undefined);
    service = new EgressControlService(
      sfuAdapter as never,
      kafkaClient as never,
    );
  });

  describe('recording', () => {
    it('starts a recording with resolution and localBackup', async () => {
      const result = await service.startRecording('session-1', {
        resolution: '1080p',
        localBackup: true,
      });

      expect(sfuAdapter.startRecording).toHaveBeenCalledWith(
        'session-1',
        '1080p',
        true,
      );
      expect(result.data).toMatchObject({
        sessionId: 'session-1',
        egressId: 'EG_REC_1',
        resolution: '1080p',
        localBackup: true,
      });
    });

    it('rejects a second concurrent recording for the same session', async () => {
      await service.startRecording('session-1', { resolution: '720p' });
      await expect(
        service.startRecording('session-1', { resolution: '720p' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(sfuAdapter.startRecording).toHaveBeenCalledTimes(1);
    });

    it('stops the recording and emits recording.completed', async () => {
      await service.startRecording('session-1', {
        resolution: '4K',
        localBackup: false,
      });
      const result = await service.stopRecording('session-1');

      expect(sfuAdapter.stopEgressById).toHaveBeenCalledWith('EG_REC_1');
      expect(kafkaClient.emit).toHaveBeenCalledTimes(1);

      const [topic, event] = kafkaClient.emit.mock.calls[0];
      expect(topic).toBe(Topics.recordingCompleted);
      expect(event).toMatchObject({
        sessionId: 'session-1',
        egressId: 'EG_REC_1',
        resolution: '4K',
        localBackup: false,
        status: 'completed',
      });
      expect(typeof event.durationMs).toBe('number');
      expect(result.data.status).toBe('completed');
    });

    it('throws when there is no active recording to stop', async () => {
      await expect(service.stopRecording('session-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(kafkaClient.emit).not.toHaveBeenCalled();
    });
  });

  describe('RTMP egress', () => {
    const dto = {
      platform: RtmpPlatform.YOUTUBE,
      rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
      streamKey: 'abcd-1234',
    };

    it('combines URL + key and never returns the stream key', async () => {
      const result = await service.startRtmp('session-1', dto);

      expect(sfuAdapter.startRtmpEgress).toHaveBeenCalledWith(
        'session-1',
        'rtmp://a.rtmp.youtube.com/live2/abcd-1234',
      );
      expect(JSON.stringify(result)).not.toContain('abcd-1234');
      expect(result.data).toMatchObject({
        sessionId: 'session-1',
        egressId: 'EG_RTMP_1',
        platform: RtmpPlatform.YOUTUBE,
      });
    });

    it('stops an RTMP egress belonging to the session', async () => {
      await service.startRtmp('session-1', dto);
      const result = await service.stopRtmp('session-1', 'EG_RTMP_1');

      expect(sfuAdapter.stopEgressById).toHaveBeenCalledWith('EG_RTMP_1');
      expect(result.data).toMatchObject({
        sessionId: 'session-1',
        egressId: 'EG_RTMP_1',
        egressStatus: 'stopped',
      });
    });

    it('rejects stopping an unknown egress or a cross-session egress', async () => {
      await service.startRtmp('session-1', dto);

      await expect(
        service.stopRtmp('session-1', 'EG_UNKNOWN'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.stopRtmp('session-2', 'EG_RTMP_1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
