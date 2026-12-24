-- "Hide" on the first steps of the home page ("Getting started"): the choice of a person, kept with their account so that it holds on
-- every device. Nobody has hidden anything until they say so.
ALTER TABLE "User" ADD COLUMN "homeStepsHidden" BOOLEAN NOT NULL DEFAULT false;
