import { main } from './e2e-week2-testnet';
import { PublicError } from './testnet-env';

// These entry-point checks deliberately have no environment, DB, RPC or signer.
// Contract math/auth and dispatcher signing are tested in their owning suites;
// the live smoke validates the actual worker, rather than a second fake keeper.
describe('week-2 smoke CLI safety', () => {
  it('prints help without loading credentials or contacting RPC', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await main(['--help']);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('Single-use'));
    } finally {
      log.mockRestore();
    }
  });
  it.each([['--fresh'], ['--resume'], ['--help', '--fresh'], ['mainnet']])(
    'rejects unsupported option %s before creating a journal',
    async (...args) => {
      await expect(main(args)).rejects.toBeInstanceOf(PublicError);
    },
  );
});
