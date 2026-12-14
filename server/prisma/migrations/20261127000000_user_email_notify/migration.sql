-- Email copies of approvals and notifications, on by default; each person can switch them off
ALTER TABLE "User" ADD COLUMN "emailNotify" BOOLEAN NOT NULL DEFAULT true;
