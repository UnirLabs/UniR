import { Injectable } from '@nestjs/common';

import {
  keeperManifestPath,
  loadKeeperDeployment,
  type KeeperDeployment,
} from '@/libs/soroban/keeper-deployment';

/** Deliberately not the worker config: read two public settings, never a signing key. */
@Injectable()
export class KeeperPublicDeployment {
  read(): { enabled: boolean; manifest: KeeperDeployment | null } {
    // An observer (KEEPER_MODE=observe) never plans or swaps, so execution stays disabled.
    const enabled =
      process.env.KEEPER_ENABLED === 'true' &&
      (process.env.KEEPER_MODE ?? 'execute') === 'execute';
    try {
      return {
        enabled,
        manifest: loadKeeperDeployment(
          keeperManifestPath(process.env.KEEPER_MANIFEST_PATH),
        ),
      };
    } catch {
      // Missing, v1, malformed or unreadable deployments are normal before step 9.
      // Never return parser/IO errors, private paths or the manifest wholesale.
      return { enabled, manifest: null };
    }
  }
}
