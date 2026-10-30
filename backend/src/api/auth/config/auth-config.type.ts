export type AuthConfig = {
  secret: string;
  expires: string;
  refreshSecret: string;
  refreshExpires: string;
  stellarSigningSecret: string;
  stellarHomeDomain: string;
  stellarWebAuthDomain: string;
  stellarChallengeTimeout: number;
};
