/**
 * NSTUANS - Event Service
 * Fetches published events, uploads cover images to Supabase Storage ('event-images'),
 * manages Google-Forms-style dynamic event registration forms, and stores submissions.
 */

(function () {
  'use strict';

  const STORAGE_BUCKET = 'event-images';
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB (matches Supabase bucket config)
  const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  const LOCAL_EVENTS_KEY = 'nstuans_local_events';
  const LOCAL_REG_KEY = 'nstuans_local_event_registrations';

  const FIELD_TYPES = [
    { value: 'text', label: 'Short Answer' },
    { value: 'textarea', label: 'Paragraph' },
    { value: 'email', label: 'Email' },
    { value: 'tel', label: 'Phone Number' },
    { value: 'number', label: 'Number' },
    { value: 'date', label: 'Date' },
    { value: 'select', label: 'Dropdown' },
    { value: 'radio', label: 'Multiple Choice' },
    { value: 'checkbox', label: 'Checkboxes' }
  ];

  const OPTION_FIELD_TYPES = ['select', 'radio', 'checkbox'];

  const CTA_PRESETS = [
    'Join Society',
    'Join Cohort',
    'Team Registration',
    'Register Now',
    'Book a Seat'
  ];

  const FORM_TEMPLATES = {
    cohort: {
      cta_label: 'Join Cohort',
      form_title: 'Cohort Registration Form',
      form_description: 'Fill in your academic details below to join this cohort. Our organizing team will review your registration and confirm via email.',
      form_submit_label: 'Submit Cohort Application',
      form_success_message: 'Your cohort application has been submitted! We will contact you soon via email or phone.',
      form_schema: [
        { id: 'q_full_name', type: 'text', label: 'Full Name', placeholder: 'e.g. Tanvir Ahmed', description: '', required: true, options: [] },
        { id: 'q_student_id', type: 'text', label: 'Student ID', placeholder: 'e.g. ASH2101001M', description: '', required: true, options: [] },
        { id: 'q_department', type: 'text', label: 'Department / Institute', placeholder: 'e.g. Department of Pharmacy', description: '', required: true, options: [] },
        { id: 'q_session', type: 'select', label: 'Session / Batch', placeholder: '', description: '', required: true, options: ['2025-2026', '2024-2025', '2023-2024', '2022-2023', '2021-2022', '2020-2021', 'Postgraduate'] },
        { id: 'q_email', type: 'email', label: 'Email Address', placeholder: 'you@student.nstu.edu.bd', description: '', required: true, options: [] },
        { id: 'q_phone', type: 'tel', label: 'Phone Number', placeholder: '017XXXXXXXX', description: '', required: true, options: [] },
        { id: 'q_motivation', type: 'textarea', label: 'Why do you want to join this cohort?', placeholder: 'Share your goals and expectations...', description: '', required: true, options: [] }
      ]
    },
    team: {
      cta_label: 'Team Registration',
      form_title: 'Team Registration Form',
      form_description: 'Register your team for the tournament. Please provide accurate captain contact details and all player names.',
      form_submit_label: 'Register Team',
      form_success_message: 'Your team has been registered! Our sports committee will share fixtures and confirmation shortly.',
      form_schema: [
        { id: 'q_team_name', type: 'text', label: 'Team Name', placeholder: 'e.g. NSTU Strikers', description: '', required: true, options: [] },
        { id: 'q_category', type: 'radio', label: 'Tournament Category', placeholder: '', description: '', required: true, options: ['Football', 'Cricket', 'Badminton', 'Table Tennis', 'Chess'] },
        { id: 'q_captain_name', type: 'text', label: 'Team Captain Name', placeholder: 'Full name of captain', description: '', required: true, options: [] },
        { id: 'q_captain_dept', type: 'text', label: 'Department / Hall', placeholder: 'e.g. CSTE / BSM Hall', description: '', required: true, options: [] },
        { id: 'q_captain_phone', type: 'tel', label: 'Captain Phone Number', placeholder: '017XXXXXXXX', description: '', required: true, options: [] },
        { id: 'q_captain_email', type: 'email', label: 'Captain Email', placeholder: 'captain@student.nstu.edu.bd', description: '', required: true, options: [] },
        { id: 'q_players', type: 'textarea', label: 'Team Members (Name & Student ID)', placeholder: '1. Name - ID\n2. Name - ID\n3. Name - ID', description: 'List every player on your roster, one per line.', required: true, options: [] }
      ]
    },
    workshop: {
      cta_label: 'Register Now',
      form_title: 'Event Registration Form',
      form_description: 'Reserve your seat for this seminar or workshop by completing the short form below.',
      form_submit_label: 'Confirm Registration',
      form_success_message: 'Registration confirmed! We look forward to seeing you at the event.',
      form_schema: [
        { id: 'q_full_name', type: 'text', label: 'Full Name', placeholder: 'e.g. Farhana Akter', description: '', required: true, options: [] },
        { id: 'q_student_id', type: 'text', label: 'Student ID (if applicable)', placeholder: 'e.g. MUH2201012F', description: '', required: false, options: [] },
        { id: 'q_department', type: 'text', label: 'Department / Organization', placeholder: 'e.g. Microbiology', description: '', required: true, options: [] },
        { id: 'q_email', type: 'email', label: 'Email Address', placeholder: 'name@example.com', description: '', required: true, options: [] },
        { id: 'q_phone', type: 'tel', label: 'Phone Number', placeholder: '017XXXXXXXX', description: '', required: true, options: [] },
        { id: 'q_session_choice', type: 'checkbox', label: 'Which sessions will you attend?', placeholder: '', description: '', required: false, options: ['Opening Keynote', 'Panel Discussion', 'Workshop / Q&A'] }
      ]
    }
  };

  const FALLBACK_EVENTS = [
    {
      id: 'fallback-evt-1',
      title: 'Annual Campus Anti-Drug Awareness Rally',
      slug: 'campus-awareness-rally',
      short_description: 'Join fellow students and faculty members in the central rally across NSTU campus premises.',
      description: 'The Noakhali Science and Technology University Anti-Narcotics Society (NSTUANS) cordially invites all students, faculty members, researchers, and campus staff to take part in our signature awareness campaign. Our rally serves as a high-visibility, proactive demonstration of unity against substance abuse.',
      cover_image: '/assets/images/Event Opening Ceremony.jpeg',
      location: 'Central Auditorium & Campus Premises, NSTU',
      start_datetime: '2026-11-15T10:00:00+06:00',
      end_datetime: '2026-11-15T13:00:00+06:00',
      status: 'published',
      category: 'Campus Advocacy',
      cta_label: 'Join Society',
      registration_enabled: false,
      form_schema: []
    },
    {
      id: 'fallback-evt-2',
      title: 'Keynote Seminar: Youth Health & Narcotics Prevention',
      slug: 'keynote-seminar-youth-health',
      short_description: 'Interactive talk with medical researchers and youth counseling experts on prevention strategies.',
      description: 'Interactive keynote address featuring healthcare experts, faculty mentors, and youth development specialists addressing pharmacological impacts and psychological resilience strategies.',
      cover_image: '/assets/images/Speaker.jpeg',
      location: 'NSTU Seminar Hall, Academic Building 2',
      start_datetime: '2026-12-02T15:00:00+06:00',
      end_datetime: '2026-12-02T17:30:00+06:00',
      status: 'published',
      category: 'Scientific Seminar',
      cta_label: 'Register Now',
      registration_enabled: false,
      form_schema: []
    },
    {
      id: 'fallback-evt-3',
      title: 'Inter-Department Poster & Research Exhibition',
      slug: 'inter-department-poster-exhibition',
      short_description: 'Student poster competition showcasing creative anti-narcotics messaging and analytical posters.',
      description: 'Creative poster exhibition and presentation of youth anti-narcotics research ideas evaluating risk patterns and student health interventions.',
      cover_image: '/assets/images/Poster Presentation.jpeg',
      location: 'Academic Building 1 Concourse',
      start_datetime: '2026-12-18T11:00:00+06:00',
      end_datetime: '2026-12-18T16:00:00+06:00',
      status: 'published',
      category: 'Student Competition',
      cta_label: 'Team Registration',
      registration_enabled: false,
      form_schema: []
    }
  ];

  function getSafeImageUrl(url, relativePrefix) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(raw)) return raw;
    if (raw.startsWith('/assets/')) {
      return relativePrefix ? `${relativePrefix}${raw.slice(1)}` : raw;
    }
    if (raw.startsWith('./') || raw.startsWith('../') || raw.startsWith('/')) {
      return raw;
    }
    return '';
  }

  function normalizeFormSchema(rawSchema) {
    let arr = rawSchema;
    if (typeof rawSchema === 'string') {
      try {
        arr = JSON.parse(rawSchema);
      } catch (e) {
        return [];
      }
    }
    if (!Array.isArray(arr)) return [];

    const validTypes = FIELD_TYPES.map(t => t.value);
    return arr
      .filter(q => q && typeof q === 'object' && String(q.label || '').trim().length > 0)
      .map((q, idx) => {
        const type = validTypes.includes(q.type) ? q.type : 'text';
        const options = Array.isArray(q.options)
          ? q.options.map(o => String(o || '').trim()).filter(Boolean)
          : [];
        return {
          id: String(q.id || `q_${idx + 1}`).trim(),
          type,
          label: String(q.label || '').trim(),
          description: String(q.description || '').trim(),
          placeholder: String(q.placeholder || '').trim(),
          required: Boolean(q.required),
          options
        };
      });
  }

  function getLocalEvents() {
    try {
      const stored = JSON.parse(localStorage.getItem(LOCAL_EVENTS_KEY) || '[]');
      if (Array.isArray(stored) && stored.length > 0) {
        return stored;
      }
    } catch (e) {
      // Ignore storage errors
    }
    return [];
  }

  function setLocalEvents(events) {
    localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(events || []));
  }

  function getLocalRegistrations() {
    try {
      const stored = JSON.parse(localStorage.getItem(LOCAL_REG_KEY) || '[]');
      return Array.isArray(stored) ? stored : [];
    } catch (e) {
      return [];
    }
  }

  function setLocalRegistrations(list) {
    localStorage.setItem(LOCAL_REG_KEY, JSON.stringify(list || []));
  }

  const EventService = {
    STORAGE_BUCKET,
    FIELD_TYPES,
    OPTION_FIELD_TYPES,
    CTA_PRESETS,
    FORM_TEMPLATES,
    FALLBACK_EVENTS,
    getSafeImageUrl,
    normalizeFormSchema,
    getLocalEvents,
    setLocalEvents,

    uploadEventCover: async function (file) {
      if (!file) throw new Error('No image file selected.');
      if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        throw new Error('Please upload a JPG, PNG, or WebP image.');
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new Error('Cover image must be 10 MB or smaller.');
      }

      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Could not read the selected image file.'));
          reader.readAsDataURL(file);
        });
      }

      const rawExt = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const ext = ['jpg', 'jpeg', 'png', 'webp'].includes(rawExt) ? rawExt : 'jpg';
      const uniquePart = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const filePath = `covers/${uniquePart}.${ext}`;

      const { error: uploadError } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(filePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = client.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(filePath);

      if (!publicUrlData?.publicUrl) {
        throw new Error('Upload succeeded, but could not generate the public image URL.');
      }

      return publicUrlData.publicUrl;
    },

    getEvents: async function (options = {}) {
      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        const local = getLocalEvents().filter(e => e.status === 'published');
        return { data: local.length > 0 ? local : FALLBACK_EVENTS, error: null, source: 'local' };
      }

      try {
        let query = client
          .from('events')
          .select('*')
          .eq('status', 'published')
          .order('start_datetime', { ascending: true });

        if (options.limit) {
          query = query.limit(options.limit);
        }

        const { data, error } = await query;
        if (error || !data || data.length === 0) {
          return { data: FALLBACK_EVENTS, error: error || null, source: 'fallback' };
        }
        return { data, error: null, source: 'supabase' };
      } catch (err) {
        return { data: FALLBACK_EVENTS, error: err, source: 'fallback' };
      }
    },

    getEventBySlug: async function (slug) {
      const localList = getLocalEvents();
      const localMatch = localList.find(e => e.slug === slug);
      const fallback = localMatch || FALLBACK_EVENTS.find(e => e.slug === slug) || FALLBACK_EVENTS[0];

      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        return { data: fallback, error: null, source: localMatch ? 'local' : 'fallback' };
      }

      try {
        const { data: event, error } = await client
          .from('events')
          .select('*, event_images(*)')
          .eq('slug', slug)
          .eq('status', 'published')
          .single();

        if (error || !event) {
          return { data: fallback, error: error || null, source: 'fallback' };
        }
        return { data: event, error: null, source: 'supabase' };
      } catch (err) {
        return { data: fallback, error: err, source: 'fallback' };
      }
    },

    submitEventRegistration: async function ({ eventId, eventTitle, eventSlug, responses, applicantName, applicantEmail }) {
      const record = {
        event_id: eventId,
        event_title: String(eventTitle || 'Event'),
        event_slug: String(eventSlug || ''),
        responses: responses && typeof responses === 'object' ? responses : {},
        applicant_name: applicantName ? String(applicantName).trim() : null,
        applicant_email: applicantEmail ? String(applicantEmail).trim() : null,
        status: 'pending'
      };

      const client = window.NSTUANS_Config?.getClient();
      if (!client || String(eventId || '').startsWith('fallback-') || String(eventId || '').startsWith('local-')) {
        const localRecord = {
          ...record,
          id: 'local-reg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
          created_at: new Date().toISOString()
        };
        const all = getLocalRegistrations();
        all.unshift(localRecord);
        setLocalRegistrations(all);
        return { data: localRecord, error: null, source: 'local' };
      }

      const { data, error } = await client
        .from('event_registrations')
        .insert([record])
        .select('id')
        .maybeSingle();

      // When RLS forbids public SELECT after INSERT, retry without returning row
      if (error && /select|policy|permission/i.test(error.message || '')) {
        const retry = await client.from('event_registrations').insert([record]);
        if (retry.error) throw retry.error;
        return { data: record, error: null, source: 'supabase' };
      }

      if (error) throw error;
      return { data: data || record, error: null, source: 'supabase' };
    },

    getEventRegistrations: async function (eventId) {
      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        const all = getLocalRegistrations();
        return {
          data: eventId ? all.filter(r => r.event_id === eventId) : all,
          error: null,
          source: 'local'
        };
      }

      let query = client
        .from('event_registrations')
        .select('*')
        .order('created_at', { ascending: false });

      if (eventId) {
        query = query.eq('event_id', eventId);
      }

      const { data, error } = await query;
      if (error) {
        return { data: [], error, source: 'supabase' };
      }
      return { data: Array.isArray(data) ? data : [], error: null, source: 'supabase' };
    },

    updateEventRegistrationStatus: async function (id, status, adminNotes) {
      const client = window.NSTUANS_Config?.getClient();
      if (!client || String(id || '').startsWith('local-reg-')) {
        const all = getLocalRegistrations();
        const idx = all.findIndex(r => r.id === id);
        if (idx >= 0) {
          all[idx].status = status;
          all[idx].admin_notes = adminNotes;
          all[idx].reviewed_at = new Date().toISOString();
          setLocalRegistrations(all);
        }
        return { error: null };
      }

      const updatePayload = {
        status,
        admin_notes: adminNotes || null,
        reviewed_at: new Date().toISOString()
      };
      const user = window.NSTUANS_Auth?.getUser();
      if (user?.id) updatePayload.reviewed_by = user.id;

      const { error } = await client
        .from('event_registrations')
        .update(updatePayload)
        .eq('id', id);

      if (error) throw error;
      return { error: null };
    },

    deleteEventRegistration: async function (id) {
      const client = window.NSTUANS_Config?.getClient();
      if (!client || String(id || '').startsWith('local-reg-')) {
        setLocalRegistrations(getLocalRegistrations().filter(r => r.id !== id));
        return { error: null };
      }

      const { error } = await client
        .from('event_registrations')
        .delete()
        .eq('id', id);

      if (error) throw error;
      return { error: null };
    }
  };

  window.NSTUANS_EventService = EventService;
})();
