import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { Response } from 'express';
import { appPool } from '@hiravo/db';

@Controller()
export class HealthController {
  @Get('healthz')
  liveness() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  @Get('readyz')
  async readiness(@Res() res: Response) {
    try {
      // Check database
      await appPool.query('SELECT 1');

      return res.status(HttpStatus.OK).json({
        status: 'ready',
        checks: {
          database: 'healthy',
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        status: 'unready',
        error: err.message,
        timestamp: new Date().toISOString(),
      });
    }
  }
}
