-- The interactive tutorial: where each person stands in it, kept with their account so that it is taken up again on any device. Everybody
-- starts at NEW, the accounts of before included: the home page offers it once, and "Later" is an answer.
CREATE TYPE "TutorialState" AS ENUM ('NEW', 'ACTIVE', 'LATER', 'DONE');

ALTER TABLE "User" ADD COLUMN "tutorialState" "TutorialState" NOT NULL DEFAULT 'NEW',
ADD COLUMN "tutorialStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "tutorialTrack" TEXT;
