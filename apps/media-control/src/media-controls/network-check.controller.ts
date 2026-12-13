import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

/**
 * Pre-flight connectivity check backing the Studio "Network Health" indicator
 * and the Requirements & Checklist internet recommendation.
 *
 * The client measures its own round trip by echoing `serverTimeMs`; a server
 * cannot measure a client's bandwidth, so the 5 Mbps figure is published as
 * guidance rather than a measured value.
 */
@ApiTags('Network')
@Controller('api')
export class NetworkCheckController {
  @Get('network-check')
  @ApiOperation({
    summary: 'Network pre-flight / ping',
    description:
      'Returns a server timestamp for client round-trip measurement plus the ' +
      'minimum recommended bandwidth for HD broadcasting.',
  })
  @ApiResponse({
    status: 200,
    description: 'Network check response.',
    schema: {
      example: {
        status: 'ok',
        serverTimeMs: 1705315800000,
        timestamp: '2025-01-15T10:30:00.000Z',
        minimumRecommendedMbps: 5,
        message:
          'Measure round trip by echoing serverTimeMs. Minimum 5 Mbps recommended.',
      },
    },
  })
  check() {
    return {
      status: 'ok',
      serverTimeMs: Date.now(),
      timestamp: new Date().toISOString(),
      minimumRecommendedMbps: 5,
      message:
        'Measure round trip by echoing serverTimeMs. Minimum 5 Mbps recommended.',
    };
  }
}
