import { Module } from '@nestjs/common';

import { BasesController } from './bases.controller.js';
import { BasesService } from './bases.service.js';

@Module({
  providers: [BasesService],
  controllers: [BasesController],
})
export class BasesModule {}
