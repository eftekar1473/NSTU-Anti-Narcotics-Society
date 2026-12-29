/**
 * NSTUANS - Leadership & Committee Service
 * Fetches verified advisors, founders, conveners, and executive committee members.
 * Supports uploading leader profile images to the 'leader-profiles' Supabase Storage bucket.
 */

(function () {
  'use strict';

  const VALID_SECTIONS = ['advisory', 'founder', 'convener', 'executive'];
  const SECTION_LABELS = {
    advisory: 'Advisory Board',
    founder: 'Founder',
    convener: 'Convener',
    executive: 'Executive Committee'
  };

  const STORAGE_BUCKET = 'leader-profiles';
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB (matches Supabase bucket config)
  const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  function normalizeSection(member) {
    if (!member) return 'executive';

    const directSection = String(member.section || '').trim().toLowerCase();
    if (VALID_SECTIONS.includes(directSection)) {
      return directSection;
    }

    const posCategory = String(member.committee_positions?.category || member.category || '').trim().toLowerCase();
    if (VALID_SECTIONS.includes(posCategory)) {
      return posCategory;
    }

    const titleText = String(
      member.designation ||
      member.title ||
      member.committee_positions?.title ||
      member.role ||
      ''
    ).toLowerCase();

    if (titleText.includes('founder')) return 'founder';
    if (titleText.includes('convener') || titleText.includes('convenor')) return 'convener';
    if (titleText.includes('advis') || titleText.includes('patron')) return 'advisory';
    return 'executive';
  }

  function getDisplayTitle(member) {
    if (!member) return '';
    return String(
      member.designation ||
      member.committee_positions?.title ||
      member.title ||
      member.role ||
      ''
    ).trim();
  }

  function getSafeImageUrl(url, relativePrefix) {
    const raw = String(url || '').trim();
    if (!raw) return '';

    if (/^https?:\/\//i.test(raw)) {
      return raw;
    }
    if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(raw)) {
      return raw;
    }
    if (raw.startsWith('/assets/')) {
      return relativePrefix ? `${relativePrefix}${raw.slice(1)}` : raw;
    }
    if (raw.startsWith('./') || raw.startsWith('../') || raw.startsWith('/')) {
      return raw;
    }
    return '';
  }

  function buildGroupObject(members) {
    const grouped = {
      advisory: [],
      founder: [],
      convener: [],
      executive: []
    };

    (members || []).forEach(member => {
      const section = normalizeSection(member);
      grouped[section].push({
        ...member,
        section,
        display_title: getDisplayTitle(member)
      });
    });

    Object.keys(grouped).forEach(key => {
      grouped[key].sort((a, b) => {
        const orderA = Number.isFinite(Number(a.display_order)) ? Number(a.display_order) : 9999;
        const orderB = Number.isFinite(Number(b.display_order)) ? Number(b.display_order) : 9999;
        if (orderA !== orderB) return orderA - orderB;
        return String(a.full_name || '').localeCompare(String(b.full_name || ''));
      });
    });

    return grouped;
  }

  function getLocalFallbackLeaders() {
    try {
      const stored = JSON.parse(localStorage.getItem('nstuans_local_leaders') || '[]');
      if (Array.isArray(stored) && stored.length > 0) {
        return stored.filter(m => m && m.is_active !== false && m.is_verified !== false);
      }
    } catch (e) {
      // Ignore storage parsing errors
    }
    return [];
  }

  const LeaderService = {
    VALID_SECTIONS,
    SECTION_LABELS,
    STORAGE_BUCKET,
    normalizeSection,
    getDisplayTitle,
    getSafeImageUrl,

    getAllVerifiedLeaders: async function () {
      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        return { data: getLocalFallbackLeaders(), error: null, source: 'local' };
      }

      try {
        const { data, error } = await client
          .from('committee_members')
          .select('*, committee_positions(id, title, category), committee_terms(id, term_name)')
          .eq('is_active', true)
          .eq('is_verified', true)
          .order('display_order', { ascending: true });

        if (error) {
          console.warn('NSTUANS: Could not fetch committee_members from Supabase:', error.message);
          return { data: [], error, source: 'supabase' };
        }

        return { data: Array.isArray(data) ? data : [], error: null, source: 'supabase' };
      } catch (err) {
        console.warn('NSTUANS: Error fetching leaders:', err);
        return { data: [], error: err, source: 'supabase' };
      }
    },

    getLeadersBySection: async function () {
      const result = await this.getAllVerifiedLeaders();
      return {
        data: buildGroupObject(result.data),
        error: result.error,
        source: result.source
      };
    },

    // Kept for backward compatibility
    getAdvisors: async function () {
      const result = await this.getLeadersBySection();
      return { data: result.data.advisory, error: result.error };
    },

    uploadLeaderPhoto: async function (file) {
      if (!file) {
        throw new Error('No image file selected.');
      }
      if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        throw new Error('Please upload a JPG, PNG, or WebP image.');
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new Error('Image must be 5 MB or smaller.');
      }

      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        // Preview/local fallback when Supabase is not configured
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
      const filePath = `profiles/${uniquePart}.${ext}`;

      const { error: uploadError } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(filePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false
        });

      if (uploadError) {
        throw uploadError;
      }

      const { data: publicUrlData } = client.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(filePath);

      if (!publicUrlData?.publicUrl) {
        throw new Error('Upload succeeded, but could not generate the public image URL.');
      }

      return publicUrlData.publicUrl;
    },

    getCurrentTerm: async function () {
      const client = window.NSTUANS_Config?.getClient();
      if (!client) {
        return { data: { term_name: '2025-2026', is_current: true }, error: null };
      }

      try {
        const { data } = await client
          .from('committee_terms')
          .select('*')
          .eq('is_current', true)
          .limit(1)
          .maybeSingle();

        return { data: data || { term_name: '2025-2026' }, error: null };
      } catch (err) {
        return { data: { term_name: '2025-2026' }, error: null };
      }
    }
  };

  window.NSTUANS_LeaderService = LeaderService;
})();
