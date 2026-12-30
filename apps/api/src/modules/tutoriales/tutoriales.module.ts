import { Module } from '@nestjs/common';

import { EditorTutorialesGuard, TutorialesController } from './tutoriales.controller.js';
import { TutorialesService } from './tutoriales.service.js';

@Module({
  providers: [TutorialesService, EditorTutorialesGuard],
  controllers: [TutorialesController],
})
export class TutorialesModule {}
