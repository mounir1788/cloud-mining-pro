-- Plan catalogue v2: Mini ($20), Basic ($45), Standard ($105), Pro ($500), Elite ($1100).
-- The new plans are created by the idempotent seed (`prisma db seed`).
-- The first three plans are retired from sale; existing contracts keep their snapshot terms
-- and administrators can re-activate them in Admin → Plans.
UPDATE "mining_plans"
SET "isActive" = false, "isFeatured" = false, "updatedAt" = now()
WHERE "slug" IN ('starter', 'professional', 'advanced');
