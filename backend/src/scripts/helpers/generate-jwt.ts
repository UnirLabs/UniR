import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AuthService } from '@/api/auth/auth.service';
import { Uuid } from '@/common/types/common.type';

import { AppModule } from '../../app.module';
import { closeScriptApp, getScriptLogLevel } from '../script-utils';

async function bootstrap() {
  // Get user UUID from command line arguments
  const userUuid = process.argv[2];

  if (!userUuid) {
    console.error('Error: User UUID is required');
    console.error('Usage: pnpm jwt:generate <user-uuid>');
    process.exitCode = 1;
    return;
  }

  // Validate UUID format (basic check)
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(userUuid)) {
    console.error('Error: Invalid UUID format');
    process.exitCode = 1;
    return;
  }

  // Bootstrap NestJS application
  const app = await NestFactory.create(AppModule, {
    logger: getScriptLogLevel(),
  });

  try {
    // Get required services
    const authService = app.get<AuthService>(AuthService);

    // Login as user
    const { accessToken } = await authService.getUserJwt(userUuid as Uuid);

    // Output access token
    console.log(accessToken);
  } catch (error) {
    console.error('Error generating access token:', error);
    process.exitCode = 1;
  } finally {
    await closeScriptApp(app);
  }
}

void bootstrap();
