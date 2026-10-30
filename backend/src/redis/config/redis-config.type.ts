export type RedisConfig = {
  host?: string;
  port: number;
  password?: string;
  tlsEnabled: boolean;
  prefix?: string;
};
