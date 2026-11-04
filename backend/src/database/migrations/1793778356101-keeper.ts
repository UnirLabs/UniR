import { MigrationInterface, QueryRunner } from 'typeorm';

export class Keeper1793778356101 implements MigrationInterface {
  name = 'Keeper1793778356101';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "keeper_cursor" (
                "vault" character varying(56) NOT NULL,
                "last_ledger" bigint NOT NULL,
                "cursor" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_11431866d546a568b7fa4248b2a" PRIMARY KEY ("vault")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "vault_event" (
                "event_id" character varying(200) NOT NULL,
                "vault" character varying(56) NOT NULL,
                "type" integer NOT NULL,
                "tx_hash" character varying(64),
                "ledger" bigint NOT NULL,
                "payload" jsonb NOT NULL,
                "processed" boolean NOT NULL DEFAULT false,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_aa636764815ccbd4e557e287e8a" PRIMARY KEY ("event_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_a4d2f75a01aa43a80acb1b7d26" ON "vault_event" ("vault", "processed", "ledger")
        `);
    await queryRunner.query(`
            CREATE TABLE "swap_intent" (
                "intent_id" character varying(64) NOT NULL,
                "vault" character varying(56) NOT NULL,
                "signer" character varying(56) NOT NULL,
                "trigger_event" character varying(200) NOT NULL,
                "side" integer NOT NULL,
                "leg_index" integer NOT NULL,
                "token_in" character varying(56) NOT NULL,
                "token_out" character varying(56) NOT NULL,
                "amount_in" numeric(39, 0) NOT NULL,
                "min_out" numeric(39, 0) NOT NULL,
                "status" integer NOT NULL DEFAULT '1',
                "tx_hash" character varying(64),
                "valid_until" bigint,
                "submission_ledger" bigint,
                "amount_out" numeric(39, 0),
                "error" character varying(200),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_96f80d34c69eda243f4bc3a9f92" PRIMARY KEY ("intent_id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "IDX_4e57cf38eb3b8787a906a4871e" ON "swap_intent" ("signer")
            WHERE "status" = 2
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_ecfed2ff4f23692d61acf66c34" ON "swap_intent" ("vault", "status")
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DROP INDEX "public"."IDX_ecfed2ff4f23692d61acf66c34"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_4e57cf38eb3b8787a906a4871e"
        `);
    await queryRunner.query(`
            DROP TABLE "swap_intent"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_a4d2f75a01aa43a80acb1b7d26"
        `);
    await queryRunner.query(`
            DROP TABLE "vault_event"
        `);
    await queryRunner.query(`
            DROP TABLE "keeper_cursor"
        `);
  }
}
