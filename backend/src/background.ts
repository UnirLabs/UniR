import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { BackgroundAppModule } from './background-app.module';

async function bootstrap() {
  const app = await NestFactory.create(BackgroundAppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  app.flushLogs();

  await app.init();
}

void bootstrap();
