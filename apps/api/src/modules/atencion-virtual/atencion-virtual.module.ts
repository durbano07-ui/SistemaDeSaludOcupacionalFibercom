import { Module } from '@nestjs/common';

import { CorreoModule } from '../../common/correo/correo.module.js';
import { AtencionVirtualController } from './atencion-virtual.controller.js';
import { AtencionVirtualService } from './atencion-virtual.service.js';
import { GoogleMeetService } from './google-meet.service.js';

@Module({
  imports: [CorreoModule],
  controllers: [AtencionVirtualController],
  providers: [AtencionVirtualService, GoogleMeetService],
})
export class AtencionVirtualModule {}
