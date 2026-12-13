import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SessionsModule } from '../sessions/sessions.module';
import { SfuAdapterModule } from '../sfu-adapter/sfu-adapter.module';
import { getKafkaClientOptions } from '../config/kafka.config';
import { TokenController } from './token.controller';
import { EgressControlController } from './egress-control.controller';
import { NetworkCheckController } from './network-check.controller';
import { EgressControlService } from './egress-control.service';

/**
 * Session-scoped media control endpoints that complement the existing
 * session/signaling/egress APIs:
 *   - POST   /api/sessions/{id}/token
 *   - POST   /api/sessions/{id}/recording/start
 *   - POST   /api/sessions/{id}/recording/stop
 *   - POST   /api/sessions/{id}/egress/rtmp
 *   - DELETE /api/sessions/{id}/egress/rtmp/{egressId}
 *   - GET    /api/network-check
 *
 * Kept in its own module so it can depend on both SessionsService (existence
 * checks) and the SFU adapter without introducing an import cycle with the
 * EgressModule that SessionsModule already consumes.
 */
@Module({
  imports: [
    SessionsModule,
    SfuAdapterModule,
    ClientsModule.registerAsync([
      {
        name: 'KAFKA_SERVICE',
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.KAFKA,
          options: {
            client: getKafkaClientOptions(configService),
          },
        }),
        inject: [ConfigService],
      },
    ]),
  ],
  controllers: [
    TokenController,
    EgressControlController,
    NetworkCheckController,
  ],
  providers: [EgressControlService],
  exports: [EgressControlService],
})
export class MediaControlsModule {}
