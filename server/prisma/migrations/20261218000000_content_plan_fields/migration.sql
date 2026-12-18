-- Content plan columns from the 2027 "Content Database" sheet, and the month's featured solution
ALTER TABLE "Post" ADD COLUMN "contentCode" TEXT,
ADD COLUMN "occasion" TEXT,
ADD COLUMN "featuredSolution" TEXT,
ADD COLUMN "cta" TEXT,
ADD COLUMN "objective" TEXT,
ADD COLUMN "draftDue" DATE;

ALTER TABLE "MonthlyTheme" ADD COLUMN "featured" TEXT;
