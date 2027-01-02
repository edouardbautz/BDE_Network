-- What must be true of the answers of the events to the form of the staff (see invariants.ts), on a platform that has the form it started
-- with. Kept apart from invariants.sql because a database of an older version, which the update suite looks at after the way back, does not
-- have this column at all.
SELECT 'an_intra_kind_is_one_the_intra_offers' AS invariant, id AS detail
FROM "Event"
WHERE "formAnswers" ? 'kind' AND "formAnswers"->>'kind' NOT IN ('pedago-rush', 'pedago-piscine', 'pedago-partnership', 'meet-conference', 'meet-meet-up', 'meet-event', 'association', 'speed-working-hackathon', 'speed-working-workshop', 'speed-working-challenge', 'extern')
UNION ALL
SELECT 'the_keywords_of_an_event_are_not_empty', id
FROM "Event"
WHERE "formAnswers" ? 'keywords' AND btrim("formAnswers"->>'keywords', ' ,') = ''
UNION ALL
SELECT 'a_cut_series_row_has_the_intra_fields_of_its_first_row', e."id"
FROM "Event" e JOIN "Event" first ON first."id" = e."seriesId"
WHERE (e."formAnswers" IS NULL) <> (first."formAnswers" IS NULL)
