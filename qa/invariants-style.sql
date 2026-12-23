-- What must be true of the style of the notifications (see invariants.ts). Kept apart because a database of an older version, which the
-- update suite looks at after the way back, does not have these tables.
SELECT 'the_style_has_its_version_in_the_history' AS invariant, s."id" AS detail
FROM "NotificationStyle" s
WHERE NOT EXISTS (SELECT 1 FROM "NotificationStyleVersion" v WHERE v."version" = s."version" AND v."content" = s."content")
UNION ALL
SELECT 'a_style_author_id_is_the_account_of_the_author_login', s."id"
FROM "NotificationStyle" s JOIN "User" u ON u."id" = s."updatedById" WHERE u."login" <> s."updatedByLogin"
UNION ALL
SELECT 'a_style_version_author_id_is_the_account_of_the_author_login', v."id"
FROM "NotificationStyleVersion" v JOIN "User" u ON u."id" = v."authorId" WHERE u."login" <> v."authorLogin"
UNION ALL
SELECT 'a_conversion_is_asked_for_or_done', "id"
FROM "NotificationStyle" WHERE "conversion" IS NOT NULL AND COALESCE("conversion"->>'status', '') NOT IN ('pending', 'done')
