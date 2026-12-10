import { Module } from '@nestjs/common';

import { LogsController } from './logs.controller.js';
import { LogsService } from './logs.service.js';

@Module({
  providers: [LogsService],
  controllers: [LogsController],
})
export class LogsModule {}
