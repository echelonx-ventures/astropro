-- AlterEnum
-- This migration adds ADMIN role to the UserRole enum
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'ADMIN';