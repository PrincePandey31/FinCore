-- CreateTable
CREATE TABLE "infrastructure_probes" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "infrastructure_probes_pkey" PRIMARY KEY ("id")
);
