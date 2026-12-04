-- Migration: 0033_reports (down)

DROP INDEX IF EXISTS idx_reports_target;
DROP INDEX IF EXISTS idx_reports_reporter;
DROP INDEX IF EXISTS idx_reports_status;
DROP INDEX IF EXISTS uq_reports_reporter_target;
DROP TABLE IF EXISTS reports CASCADE;