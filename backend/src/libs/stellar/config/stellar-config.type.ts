export enum StellarNetwork {
  TESTNET = 'TESTNET',
  PUBLIC = 'PUBLIC',
}

export type StellarConfig = {
  network: StellarNetwork;
  networkPassphrase: string;
  rpcUrl: string;
  friendbotUrl?: string;
  explorerUrl: string;
  usdcCode: string;
  usdcIssuer: string;
  usdcContractId?: string;
};
