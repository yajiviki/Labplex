ALTER TABLE "User"
ADD COLUMN "assignedLabIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "User"
SET "assignedLabIds" = ARRAY["labId"]::TEXT[]
WHERE cardinality("assignedLabIds") = 0;
