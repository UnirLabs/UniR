export type AuthConfig = {
  secret: string;
  expires: string;
  refreshSecret: string;
  refreshExpires: string;
  stellarSigningSecret: string;
  stellarNetworkPassphrase: string;
  stellarHomeDomain: string;
  stellarWebAuthDomain: string;
  stellarChallengeTimeout: number;
};
