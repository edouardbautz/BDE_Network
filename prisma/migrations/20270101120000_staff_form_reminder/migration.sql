-- The staff's own form: the start of the date a forgotten sending was last recalled for, so that it is recalled once for each date.
ALTER TABLE "IntraRequest" ADD COLUMN "remindedFor" TIMESTAMP(3);
