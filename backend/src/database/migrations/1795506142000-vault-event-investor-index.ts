import { MigrationInterface, QueryRunner } from 'typeorm';

export class VaultEventInvestorIndex1795506142000 implements MigrationInterface {
  name = 'VaultEventInvestorIndex1795506142000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE INDEX "IDX_vault_event_investor_ledger"
            ON "vault_event" ("vault", ((payload->'topics'->>1)), "ledger")
            WHERE "type" IN (1, 2, 3)
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DROP INDEX "public"."IDX_vault_event_investor_ledger"
        `);
  }
}
