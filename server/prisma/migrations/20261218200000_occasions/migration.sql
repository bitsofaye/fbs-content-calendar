ALTER TABLE "MonthlyTheme" ADD COLUMN "holidays" TEXT;

CREATE TABLE "Occasion" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "start" DATE NOT NULL,
    "end" DATE,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "confirmation" TEXT,
    "source" TEXT,
    "relevance" TEXT,
    "solution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Occasion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Occasion_clientId_start_idx" ON "Occasion"("clientId", "start");

ALTER TABLE "Occasion" ADD CONSTRAINT "Occasion_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
