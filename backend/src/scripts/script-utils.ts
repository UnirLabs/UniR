import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { type INestApplication, type LogLevel } from '@nestjs/common';
import type { Cache } from 'cache-manager';

type RedisBackedCache = Cache & {
  store?: {
    client?: {
      quit: () => Promise<unknown>;
    };
  };
};

export async function closeScriptApp(app: INestApplication): Promise<void> {
  const cacheManager = app.get<RedisBackedCache>(CACHE_MANAGER, {
    strict: false,
  });

  try {
    await app.close();
  } finally {
    await cacheManager?.store?.client?.quit();
  }
}

export function getScriptLogLevel(): LogLevel[] {
  const level = process.env.APP_LOG_LEVEL || 'log';
  const levels: LogLevel[] = ['error', 'warn', 'log', 'debug', 'verbose'];
  const index = levels.indexOf(level as LogLevel);
  if (index === -1) {
    return ['error', 'warn', 'log'];
  }
  return levels.slice(0, index + 1);
}
