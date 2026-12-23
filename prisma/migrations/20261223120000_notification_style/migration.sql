-- The style of the BDE: what every notification looks like, said once, under the templates of each notification.
-- No row is the platform's own look.

-- CreateTable
CREATE TABLE "NotificationStyle" (
    "id" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL,
    "conversion" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByLogin" TEXT NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "NotificationStyle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationStyleVersion" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "action" TEXT NOT NULL,
    "authorLogin" TEXT NOT NULL,
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationStyleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationStyleVersion_version_key" ON "NotificationStyleVersion"("version");

-- CreateIndex
CREATE INDEX "NotificationStyleVersion_authorId_idx" ON "NotificationStyleVersion"("authorId");

-- AddForeignKey
ALTER TABLE "NotificationStyle" ADD CONSTRAINT "NotificationStyle_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationStyleVersion" ADD CONSTRAINT "NotificationStyleVersion_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What Prisma cannot express: one row, and the values these text columns may hold.
ALTER TABLE "NotificationStyle"
    ADD CONSTRAINT "NotificationStyle_one_row" CHECK ("id" = 'bde'),
    ADD CONSTRAINT "NotificationStyle_version_positive" CHECK ("version" >= 1);

ALTER TABLE "NotificationStyleVersion"
    ADD CONSTRAINT "NotificationStyleVersion_version_positive" CHECK ("version" >= 1),
    ADD CONSTRAINT "NotificationStyleVersion_action_known" CHECK ("action" ~ '^(save|convert|restore:[0-9]+)$');

-- The history of a template also says what the conversion did.
ALTER TABLE "NotificationTemplateVersion"
    DROP CONSTRAINT "NotificationTemplateVersion_action_known",
    ADD CONSTRAINT "NotificationTemplateVersion_action_known" CHECK ("action" ~ '^(save|reset|convert|restore:[0-9]+)$');

-- A platform that customised its notifications has them converted once, when the application starts
-- (src/lib/notifications/templates/convert-run.ts): this row, with an empty style, asks for it. Until then nothing looks different.
INSERT INTO "NotificationStyle" ("id", "content", "version", "conversion", "updatedAt", "updatedByLogin")
SELECT 'bde', '{}', 1, '{"status":"pending"}', CURRENT_TIMESTAMP, 'system'
WHERE EXISTS (SELECT 1 FROM "NotificationTemplate");

INSERT INTO "NotificationStyleVersion" ("id", "version", "content", "action", "authorLogin")
SELECT 'style-first-version', 1, '{}', 'save', 'system'
WHERE EXISTS (SELECT 1 FROM "NotificationTemplate");
