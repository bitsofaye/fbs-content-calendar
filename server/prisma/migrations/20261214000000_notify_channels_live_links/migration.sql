-- Notifications outside the app: Discord, SMS, Viber (per person)
ALTER TABLE "User" ADD COLUMN "discordWebhook" TEXT;
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
ALTER TABLE "User" ADD COLUMN "smsNotify" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "viberId" TEXT;
ALTER TABLE "User" ADD COLUMN "viberNotify" BOOLEAN NOT NULL DEFAULT false;

-- Links to the published posts, to fetch engagement automatically
ALTER TABLE "Post" ADD COLUMN "liveLinks" TEXT[];
ALTER TABLE "Post" ADD COLUMN "metricsSyncedAt" TIMESTAMP(3);
