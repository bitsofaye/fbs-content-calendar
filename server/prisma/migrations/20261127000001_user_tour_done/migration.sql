-- The first-time tour: null means the person has not seen it yet.
-- Everyone who already has a login counts as done; only new logins get the tour automatically.
ALTER TABLE "User" ADD COLUMN "tourDoneAt" TIMESTAMP(3);
UPDATE "User" SET "tourDoneAt" = CURRENT_TIMESTAMP;
