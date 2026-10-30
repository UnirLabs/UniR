import { Module } from '@nestjs/common';
import { createBackgroundModules } from './utils/modules-set';

@Module({
  imports: createBackgroundModules(),
})
export class BackgroundAppModule {}
