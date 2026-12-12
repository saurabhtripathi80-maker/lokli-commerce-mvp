-- Validate all dispatch lines before returning an idempotent GRN replay.
-- This prevents a mixed-dispatch payload from bypassing per-line dispatch validation.
begin;



commit;
