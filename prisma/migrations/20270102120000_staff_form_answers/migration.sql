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

-- What the staff received of an event ("publishedContent") is kept field by field too, each with its name, so that it can still be read after
-- the form changed. The copies are written again with the same values, in the language of the BDE; an event that was on the intra stays there
-- as it was, and a copy that would lose something stops the migration.
CREATE FUNCTION pg_temp.staff_said(old JSONB, english BOOLEAN) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('title', old->'title', 'fields', jsonb_build_array(
    jsonb_build_object('id', 'organizer', 'type', 'shortText', 'value', old#>'{fields,organizerLogin}',
      'label', CASE WHEN english THEN 'Organizer''s login' ELSE 'Login de l''organisateur' END),
    jsonb_build_object('id', 'title', 'type', 'shortText', 'value', old->'title', 'from', 'title',
      'label', CASE WHEN english THEN 'Name' ELSE 'Nom' END),
    jsonb_build_object('id', 'audience', 'type', 'choice', 'value', lower(old#>>'{fields,audience}'),
      'label', CASE WHEN english THEN 'Available for' ELSE 'Disponible pour' END,
      'text', CASE old#>>'{fields,audience}'
        WHEN 'STUDENTS' THEN CASE WHEN english THEN 'Students' ELSE 'Étudiants' END
        WHEN 'PISCINERS' THEN CASE WHEN english THEN 'Pisciners' ELSE 'Piscineux' END
        WHEN 'BOTH' THEN CASE WHEN english THEN 'Both' ELSE 'Les deux' END
      END),
    jsonb_build_object('id', 'start-date', 'type', 'date', 'value', NULL, 'from', 'startDate',
      'label', CASE WHEN english THEN 'Start date' ELSE 'Date de début' END),
    jsonb_build_object('id', 'start-time', 'type', 'time', 'value', NULL, 'from', 'startTime',
      'label', CASE WHEN english THEN 'Start time' ELSE 'Heure de début' END),
    jsonb_build_object('id', 'end-date', 'type', 'date', 'value', NULL, 'from', 'endDate',
      'label', CASE WHEN english THEN 'End date' ELSE 'Date de fin' END),
    jsonb_build_object('id', 'end-time', 'type', 'time', 'value', NULL, 'from', 'endTime',
      'label', CASE WHEN english THEN 'End time' ELSE 'Heure de fin' END),
    jsonb_build_object('id', 'description', 'type', 'longText', 'value', old->'description', 'from', 'description',
      'label', 'Description'),
    jsonb_build_object('id', 'location', 'type', 'shortText', 'value', old->'location', 'from', 'location',
      'label', CASE WHEN english THEN 'Location' ELSE 'Localisation' END),
    jsonb_build_object('id', 'max-people', 'type', 'number', 'value', old#>'{fields,maxPeople}',
      'label', CASE WHEN english THEN 'Maximum number of people' ELSE 'Nombre max de personnes' END),
    jsonb_build_object('id', 'waiting-list', 'type', 'checkbox', 'value', old#>'{fields,waitingList}',
      'label', CASE WHEN english THEN 'Waiting list' ELSE 'Liste d''attente' END),
    jsonb_build_object('id', 'kind', 'type', 'choice', 'text', old#>'{fields,kind}',
      'value', regexp_replace(lower(old#>>'{fields,kind}'), '[^a-z0-9]+', '-', 'g'),
      'label', CASE WHEN english THEN 'Kind' ELSE 'Genre' END),
    jsonb_build_object('id', 'unsubscribe-hours', 'type', 'number', 'value', old#>'{fields,unsubscribeHours}',
      'label', CASE WHEN english THEN 'Delay before unsubscribing (hours)' ELSE 'Délai de désinscription (heures)' END),
    jsonb_build_object('id', 'keywords', 'type', 'shortText',
      'value', (SELECT string_agg(word, ', ' ORDER BY place) FROM jsonb_array_elements_text(old#>'{fields,keywords}') WITH ORDINALITY AS words(word, place)),
      'label', CASE WHEN english THEN 'Keywords' ELSE 'Mots-clés' END)
  ))
$$;

UPDATE "IntraRequest" SET "publishedContent" = pg_temp.staff_said(
  "publishedContent", COALESCE((SELECT "config"#>>'{bde,defaultLocale}' FROM "PlatformSettings" WHERE "id" = 'platform'), 'fr') = 'en'
) || jsonb_build_object('dates', (
  SELECT COALESCE(jsonb_agg(
    CASE WHEN date ? 'sentAs' THEN date || jsonb_build_object('sentAs', pg_temp.staff_said(
      date->'sentAs', COALESCE((SELECT "config"#>>'{bde,defaultLocale}' FROM "PlatformSettings" WHERE "id" = 'platform'), 'fr') = 'en'
    )) ELSE date END ORDER BY place
  ), '[]'::jsonb)
  FROM jsonb_array_elements("publishedContent"->'dates') WITH ORDINALITY AS dates(date, place)
))
-- a copy of a shape nobody wrote was read as no copy before, and still is
WHERE jsonb_typeof("publishedContent"->'fields') = 'object' AND jsonb_typeof("publishedContent"->'dates') = 'array';

DO $$
DECLARE
  wrong INTEGER;
BEGIN
  SELECT count(*) INTO wrong FROM "IntraRequest", LATERAL (
    SELECT "publishedContent" AS said UNION ALL
    SELECT date->'sentAs' FROM jsonb_array_elements("publishedContent"->'dates') AS dates(date) WHERE date ? 'sentAs'
  ) AS copies, LATERAL jsonb_array_elements(said->'fields') AS fields(field)
  WHERE jsonb_typeof("publishedContent"->'fields') = 'array'
    AND jsonb_typeof(field->'value') = 'null' AND field->>'id' NOT IN ('start-date', 'start-time', 'end-date', 'end-time');
  IF wrong > 0 THEN
    RAISE EXCEPTION 'staff_form_answers: % field(s) of what the staff received would be lost', wrong;
  END IF;
END $$;
