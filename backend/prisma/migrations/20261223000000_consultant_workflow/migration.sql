-- Why an application was turned down, shown to the applicant.
ALTER TABLE "consultants" ADD COLUMN "rejection_reason" TEXT;

-- When a consultation was marked completed or as a no-show.
ALTER TABLE "appointments" ADD COLUMN "completed_at" TIMESTAMP(3);

-- The consultant's public reply to a review.
ALTER TABLE "reviews" ADD COLUMN "response" TEXT,
ADD COLUMN "responded_at" TIMESTAMP(3);

-- The clean-up of finished appointments searches by status and end time.
DROP INDEX "appointments_status_idx";
CREATE INDEX "appointments_status_ends_at_idx" ON "appointments"("status", "ends_at");
