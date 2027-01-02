-- What the school's staff asks for an event becomes a form each BDE writes (src/lib/events/staff-template.ts): the answers of an event are one
-- JSON object, a value for the id of each field, in the place of seven columns written after the form of one school.
--
-- Every event that has the seven fields is copied, and the copy is read again before the migration ends: a value that is missing or different
-- stops everything, and nothing is changed (Postgres runs this whole file as one transaction). The seven columns are left as they are. They are
-- no longer read nor written, and a later version takes them out.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "formAnswers" JSONB;

UPDATE "Event" SET "formAnswers" = jsonb_build_object(
  'organizer', "intraOrganizerLogin",
  'audience', lower("intraAudience"::text),
  'max-people', "intraMaxPeople",
  'waiting-list', "intraWaitingList",
  'kind', regexp_replace(lower("intraKind"), '[^a-z0-9]+', '-', 'g'),
  'unsubscribe-hours', "intraUnsubscribeHours",
  'keywords', array_to_string("intraKeywords", ', ')
)
WHERE "intraOrganizerLogin" IS NOT NULL;

DO $$
DECLARE
  wrong INTEGER;
BEGIN
  SELECT count(*) INTO wrong FROM "Event" WHERE
    ("intraOrganizerLogin" IS NULL) <> ("formAnswers" IS NULL)
    OR ("formAnswers" IS NOT NULL AND (
      "formAnswers"->>'organizer' IS DISTINCT FROM "intraOrganizerLogin"
      OR "formAnswers"->>'audience' IS DISTINCT FROM lower("intraAudience"::text)
      OR ("formAnswers"->>'max-people')::int IS DISTINCT FROM "intraMaxPeople"
      OR ("formAnswers"->>'waiting-list')::boolean IS DISTINCT FROM "intraWaitingList"
      OR ("formAnswers"->>'unsubscribe-hours')::int IS DISTINCT FROM "intraUnsubscribeHours"
      OR string_to_array("formAnswers"->>'keywords', ', ') IS DISTINCT FROM "intraKeywords"
      OR "formAnswers"->>'kind' NOT IN (
        'pedago-rush', 'pedago-piscine', 'pedago-partnership', 'meet-conference', 'meet-meet-up', 'meet-event', 'association',
        'speed-working-hackathon', 'speed-working-workshop', 'speed-working-challenge', 'extern'
      )
    ));
  IF wrong > 0 THEN
    RAISE EXCEPTION 'staff_form_answers: % event(s) would lose what they say to the staff', wrong;
  END IF;
END $$;

ALTER TABLE "Event" ADD CONSTRAINT "Event_form_answers_object" CHECK ("formAnswers" IS NULL OR jsonb_typeof("formAnswers") = 'object');
