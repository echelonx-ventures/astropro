-- When the virus scanner found the file clean. Empty: not scanned yet, so it
-- is scanned before anyone can open it.
ALTER TABLE "documents" ADD COLUMN "scanned_at" TIMESTAMP(3);
