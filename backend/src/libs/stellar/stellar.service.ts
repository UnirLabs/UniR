import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Asset, rpc } from '@stellar/stellar-sdk';

import type { AllConfigType } from '@/config/config.type';
import {
  StellarNetwork,
  type StellarConfig,
} from './config/stellar-config.type';

export type StellarExplorerUrl = {
  tx: (id: string) => string;
  account: (id: string) => string;
  contract: (id: string) => string;
};

@Injectable()
export class StellarService {
  readonly rpc: rpc.Server;
  readonly networkPassphrase: string;
  readonly network: StellarNetwork;
  readonly friendbotUrl?: string;
  readonly usdcAsset: Asset;
  readonly usdcContractId: string;
  readonly explorerUrl: StellarExplorerUrl;

  constructor(configService: ConfigService<AllConfigType>) {
    const config = configService.getOrThrow<StellarConfig>('stellar', {
      infer: true,
    });

    this.network = config.network;
    this.networkPassphrase = config.networkPassphrase;
    this.friendbotUrl = config.friendbotUrl;
    this.rpc = new rpc.Server(config.rpcUrl, {
      allowHttp: config.rpcUrl.startsWith('http://'),
    });
    this.usdcAsset = new Asset(config.usdcCode, config.usdcIssuer);
    this.usdcContractId =
      config.usdcContractId ||
      this.usdcAsset.contractId(this.networkPassphrase);

    const explorerUrl = config.explorerUrl.replace(/\/+$/, '');
    this.explorerUrl = {
      tx: (id: string) => `${explorerUrl}/tx/${encodeURIComponent(id)}`,
      account: (id: string) =>
        `${explorerUrl}/account/${encodeURIComponent(id)}`,
      contract: (id: string) =>
        `${explorerUrl}/contract/${encodeURIComponent(id)}`,
    };
  }
}
