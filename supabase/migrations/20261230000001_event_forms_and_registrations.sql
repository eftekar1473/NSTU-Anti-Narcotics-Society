-- ==============================================================================
-- NSTUANS Migration: Dynamic Event Cover Upload, CTA Button & Google-Forms-Style Registration
-- Migration ID: 20261230000001_event_forms_and_registrations.sql
-- Purpose:
--   1. Add category, cta_label, cta_url, registration_enabled, and form builder fields to events
--   2. Create event_registrations table to store custom form responses privately
--   3. Apply strict RLS policies (public INSERT on active event forms; admin-only READ/UPDATE/DELETE)
-- ==============================================================================

-- 1. Extend public.events with category, dynamic CTA, and Google-Forms-style schema
ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS category TEXT,
    ADD COLUMN IF NOT EXISTS cta_label TEXT NOT NULL DEFAULT 'Join Society',
    ADD COLUMN IF NOT EXISTS cta_url TEXT,
    ADD COLUMN IF NOT EXISTS registration_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS form_title TEXT,
    ADD COLUMN IF NOT EXISTS form_description TEXT,
    ADD COLUMN IF NOT EXISTS form_schema JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS form_submit_label TEXT NOT NULL DEFAULT 'Submit Registration',
    ADD COLUMN IF NOT EXISTS form_success_message TEXT NOT NULL DEFAULT 'Thank you! Your registration has been submitted successfully.';

-- Ensure event-images storage bucket exists (matches 20261105000002_storage_setup.sql)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'event-images',
    'event-images',
    true,
    10485760,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Create public.event_registrations table for dynamic form submissions
CREATE TABLE IF NOT EXISTS public.event_registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    event_title TEXT NOT NULL,
    event_slug TEXT NOT NULL,
    responses JSONB NOT NULL DEFAULT '{}'::jsonb,
    applicant_name TEXT,
    applicant_email TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_notes TEXT,
    reviewed_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast admin filtering and lookup
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_created
    ON public.event_registrations (event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_event_registrations_status_created
    ON public.event_registrations (status, created_at DESC);

-- 3. Enable Row Level Security
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

-- Drop old policies if re-running migration
DROP POLICY IF EXISTS "Public can submit event registrations" ON public.event_registrations;
DROP POLICY IF EXISTS "Admins can read event registrations" ON public.event_registrations;
DROP POLICY IF EXISTS "Admins can update event registrations" ON public.event_registrations;
DROP POLICY IF EXISTS "Admins can delete event registrations" ON public.event_registrations;

-- Public (anon & authenticated) can submit responses ONLY for published events with registration enabled
CREATE POLICY "Public can submit event registrations"
    ON public.event_registrations
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (
        jsonb_typeof(responses) = 'object'
        AND EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.id = event_registrations.event_id
              AND e.status = 'published'
              AND e.registration_enabled = TRUE
        )
    );

-- Only active admins can view, update status/notes, or delete submissions (strict privacy)
CREATE POLICY "Admins can read event registrations"
    ON public.event_registrations
    FOR SELECT
    TO authenticated
    USING (public.is_active_admin());

CREATE POLICY "Admins can update event registrations"
    ON public.event_registrations
    FOR UPDATE
    TO authenticated
    USING (public.is_active_admin())
    WITH CHECK (public.is_active_admin());

CREATE POLICY "Admins can delete event registrations"
    ON public.event_registrations
    FOR DELETE
    TO authenticated
    USING (public.is_active_admin());
