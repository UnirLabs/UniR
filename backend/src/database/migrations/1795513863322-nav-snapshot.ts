import { MigrationInterface, QueryRunner } from 'typeorm';

export class NavSnapshot1795513863322 implements MigrationInterface {
  name = 'NavSnapshot1795513863322';

  // Generated; the hand-written vault_event expression index (not expressible in the
  // entity) was removed from the generated diff on purpose.
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "nav_snapshot" (
                "vault" character varying(56) NOT NULL,
                "sampled_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "ledger" bigint,
                "nav_per_share" numeric(39, 0) NOT NULL,
                "total_value" numeric(39, 0),
                "total_supply" numeric(39, 0),
                "usdc_balance" numeric(39, 0),
                "price_source" character varying(16) NOT NULL,
                "kind" smallint NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_262c3fc9d66de29eb1a32b92b68" PRIMARY KEY ("vault", "sampled_at")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_21f31f90b74290d11bacfcbc88" ON "nav_snapshot" ("vault", "kind", "sampled_at")
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DROP INDEX "public"."IDX_21f31f90b74290d11bacfcbc88"
        `);
    await queryRunner.query(`
            DROP TABLE "nav_snapshot"
        `);
  }
}
