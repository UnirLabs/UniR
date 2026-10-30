export enum CacheKey {
  SESSION_BLACKLIST = 'auth:session-blacklist:%s', // %s: sessionId
  STELLAR_CHALLENGE = 'auth:stellar-challenge:%s', // %s: challenge transaction hash
  STELLAR_ACCOUNT_STATUS = 'stellar:account-status:%s', // %s: account address
}
