import { Module } from '@nestjs/common';

import { CargosController } from './cargos.controller.js';
import { DepartamentosController } from './departamentos.controller.js';
import { DepartamentosService } from './departamentos.service.js';

@Module({
  providers: [DepartamentosService],
  controllers: [DepartamentosController, CargosController],
})
export class DepartamentosModule {}
