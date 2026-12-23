-- Set when a paid appointment is moved after its free cancellation deadline,
-- so that moving it cannot bring the refund back.
ALTER TABLE "appointments" ADD COLUMN "refund_window_closed_at" TIMESTAMP(3);
