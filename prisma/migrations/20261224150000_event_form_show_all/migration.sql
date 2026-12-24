-- "Show everything" on the form of a new event: the choice of a person, kept with their account so that it holds on every device. The form
-- is in steps until they say so.
ALTER TABLE "User" ADD COLUMN "eventFormShowAll" BOOLEAN NOT NULL DEFAULT false;
