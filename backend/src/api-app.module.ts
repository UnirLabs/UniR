import { Module } from '@nestjs/common';
import { createApiModules } from './utils/modules-set';

@Module({
  imports: createApiModules(),
})
export class ApiAppModule {}
