-- ==============================================================================
-- NSTUANS Migration: Expand Leaders Sections & Direct Title/Photo Control
-- Migration ID: 20261229000001_update_leaders_sections.sql
-- Purpose:
--   1. Allow 'founder' and 'convener' categories in committee_positions
--   2. Add 'section' and 'designation' columns directly on committee_members
--   3. Make 'department' optional (default '') since cards display Image, Name, Title
--   4. Seed default positions for all 4 leader sections
-- ==============================================================================

-- 1. Expand committee_positions category CHECK constraint
ALTER TABLE public.committee_positions
    DROP CONSTRAINT IF EXISTS committee_positions_category_check;

ALTER TABLE public.committee_positions
    ADD CONSTRAINT committee_positions_category_check
    CHECK (category IN ('advisory', 'founder', 'convener', 'executive', 'general'));

-- 2. Add direct section & designation columns to committee_members
ALTER TABLE public.committee_members
    ADD COLUMN IF NOT EXISTS section TEXT,
    ADD COLUMN IF NOT EXISTS designation TEXT;

-- Add CHECK constraint on committee_members.section
ALTER TABLE public.committee_members
    DROP CONSTRAINT IF EXISTS committee_members_section_check;

ALTER TABLE public.committee_members
    ADD CONSTRAINT committee_members_section_check
    CHECK (section IS NULL OR section IN ('advisory', 'founder', 'convener', 'executive'));

-- 3. Make department optional (cards only require image, name, title)
ALTER TABLE public.committee_members
    ALTER COLUMN department DROP NOT NULL,
    ALTER COLUMN department SET DEFAULT '';

-- 4. Backfill existing committee_members section & designation from committee_positions
UPDATE public.committee_members cm
SET
    section = COALESCE(
        cm.section,
        CASE
            WHEN cp.category IN ('advisory', 'founder', 'convener', 'executive') THEN cp.category
            WHEN LOWER(COALESCE(cp.title, '')) LIKE '%founder%' THEN 'founder'
            WHEN LOWER(COALESCE(cp.title, '')) LIKE '%convener%' THEN 'convener'
            WHEN LOWER(COALESCE(cp.title, '')) LIKE '%advis%' OR LOWER(COALESCE(cp.title, '')) LIKE '%patron%' THEN 'advisory'
            ELSE 'executive'
        END
    ),
    designation = COALESCE(cm.designation, cp.title)
FROM public.committee_positions cp
WHERE cm.position_id = cp.id
  AND (cm.section IS NULL OR cm.designation IS NULL);

-- 5. Add index for fast section-grouped ordered queries
CREATE INDEX IF NOT EXISTS idx_committee_members_section_order
    ON public.committee_members (section, display_order);

-- 6. Ensure base positions exist for all 4 leader sections
INSERT INTO public.committee_positions (title, category, rank_order) VALUES
    ('Advisory Board Member', 'advisory', 1),
    ('Founder', 'founder', 4),
    ('Convener', 'convener', 5),
    ('Joint Convener', 'convener', 6)
ON CONFLICT (title) DO NOTHING;
