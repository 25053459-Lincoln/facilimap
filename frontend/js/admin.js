/**
 * FaciliMap Admin Login & Facility CRUD Controller (T27)
 * Implements JWT authentication gate (T25) and Facility CRUD table (T22 / T23 / T24).
 */
import {
  ADMIN_FACILITY_STATUSES,
  createAdminFacility,
  fetchAdminMe,
  fetchFacilities,
  loginAdmin,
  logoutAdmin,
  softDeleteAdminFacility,
  updateAdminFacility,
  verifyAdminFacility,
} from './api.js';
import { formatVerificationTimestamp } from './detailModal.js';
import {
  escapeHtml,
  formatStatusLabel,
  getCategoryPinMeta,
  getStatusBadgeClass,
} from './pins.js';

import { isNetworkError } from './demoStore.js';

export const ADMIN_SESSION_STORAGE_KEY = 'facilimap_admin_session_v1';
export const DEMO_ADMIN_EMAIL = 'admin@facilimap.local';
export const DEMO_ADMIN_PASSWORD = 'FaciliMapDemo2026!';

/**
 * Normalize legacy/variant status values into T08/T22 lowercase status enums.
 * @param {string | null | undefined} status
 * @returns {'operational' | 'maintenance' | 'inactive'}
 */
export function normalizeFacilityStatus(status) {
  const clean = String(status ?? '').trim().toLowerCase();
  if (clean === 'maintenance') return 'maintenance';
  if (clean === 'inactive' || clean === 'closed') return 'inactive';
  return 'operational';
}

/**
 * Compute KPI summary counts across facility records.
 * @param {Array<object>} facilities
 * @returns {{ total: number, operational: number, maintenance: number, inactive: number }}
 */
export function computeAdminKpis(facilities = []) {
  const summary = {
    total: 0,
    operational: 0,
    maintenance: 0,
    inactive: 0,
  };

  if (!Array.isArray(facilities)) return summary;

  facilities.forEach((item) => {
    summary.total += 1;
    const normalized = normalizeFacilityStatus(item?.status);
    summary[normalized] += 1;
  });

  return summary;
}

/**
 * Filter admin table rows by search keyword, category (icon_key or category_id), and status.
 * @param {Array<object>} facilities
 * @param {object} filters
 * @returns {Array<object>}
 */
export function filterAdminFacilities(
  facilities = [],
  { q = '', category = 'all', status = 'all' } = {}
) {
  if (!Array.isArray(facilities)) return [];

  const cleanQ = String(q ?? '').trim().toLowerCase();
  const cleanCat = String(category ?? 'all').trim();
  const cleanStatus = String(status ?? 'all').trim().toLowerCase();

  return facilities.filter((item) => {
    if (cleanCat && cleanCat !== 'all') {
      const matchesIcon = item?.icon_key === cleanCat;
      const matchesId = String(item?.category_id ?? '') === cleanCat;
      if (!matchesIcon && !matchesId) {
        return false;
      }
    }

    if (cleanStatus && cleanStatus !== 'all') {
      if (normalizeFacilityStatus(item?.status) !== normalizeFacilityStatus(cleanStatus)) {
        return false;
      }
    }

    if (!cleanQ) return true;

    const haystack = [
      item?.facility_id,
      item?.name,
      item?.building,
      item?.floor,
      item?.category_name,
    ]
      .filter((val) => val !== null && val !== undefined && String(val).trim() !== '')
      .join(' ')
      .toLowerCase();

    return haystack.includes(cleanQ);
  });
}

function readStoredSession(storage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.accessToken !== 'string' || !parsed.accessToken) {
      return null;
    }
    if (parsed.expiresAt && Date.now() >= Number(parsed.expiresAt)) {
      storage.removeItem?.(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      user: parsed.user ?? null,
      expiresAt: parsed.expiresAt ?? null,
      verified: false,
    };
  } catch {
    return null;
  }
}

function writeStoredSession(storage, session) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(
      ADMIN_SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: session.accessToken,
        user: session.user,
        expiresAt: session.expiresAt,
      })
    );
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function clearStoredSession(storage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function setBanner(el, message = '', tone = 'info') {
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'admin-feedback-banner';
    return;
  }
  el.textContent = message;
  el.className = `admin-feedback-banner is-${tone}`;
  el.hidden = false;
}

/**
 * Create the Admin Dashboard controller managing JWT login, CRUD modal, and table state.
 * @param {object} options
 * @returns {object}
 */
export function createAdminDashboard({
  els = {},
  apiBaseUrl = 'http://localhost:3000/api',
  getCategories = () => [],
  getFallbackFacilities = () => [],
  defaultCenter = [3.1282, 101.6506],
  storage = globalThis.sessionStorage,
  onFacilitiesMutated = null,
  onAuthenticated = null,
  onSessionCleared = null,
  onTabChange = null,
  closeExtraModal = null,
} = {}) {
  const adminState = {
    session: readStoredSession(storage),
    activeTab: 'facilities',
    facilities: [],
    dataSource: 'api',
    isLoading: false,
    isSubmitting: false,
    filters: {
      q: '',
      category: 'all',
      status: 'all',
    },
    editingFacilityId: null,
    deletingFacility: null,
  };

  function isAuthenticated() {
    return Boolean(adminState.session?.accessToken);
  }

  function setSession(nextSession) {
    adminState.session = nextSession;
    if (nextSession) {
      writeStoredSession(storage, nextSession);
    } else {
      clearStoredSession(storage);
    }
  }

  function renderAuthState() {
    const authed = isAuthenticated();
    if (els.authGate) els.authGate.hidden = authed;
    if (els.workspace) els.workspace.hidden = !authed;
    if (els.openLoginBtn) els.openLoginBtn.hidden = authed;
    if (els.logoutBtn) els.logoutBtn.hidden = !authed;

    if (els.userBadge) {
      if (authed) {
        const userId = adminState.session?.user?.user_id || 'admin';
        els.userBadge.textContent = `Signed in: ${userId}`;
        els.userBadge.classList?.add('is-authenticated');
      } else {
        els.userBadge.textContent = 'Not signed in';
        els.userBadge.classList?.remove('is-authenticated');
      }
    }
  }

  function setActiveTab(tabName) {
    adminState.activeTab = tabName === 'queue' ? 'queue' : 'facilities';
    if (els.subTabButtons) {
      Array.from(els.subTabButtons).forEach((btn) => {
        const isMatch = btn.dataset?.adminTab === adminState.activeTab;
        btn.classList?.toggle('is-active', isMatch);
        btn.setAttribute?.('aria-selected', String(isMatch));
      });
    }
    if (els.facilitiesPanel) {
      els.facilitiesPanel.hidden = adminState.activeTab !== 'facilities';
    }
    if (els.queuePanel) {
      els.queuePanel.hidden = adminState.activeTab !== 'queue';
    }
    onTabChange?.(adminState.activeTab);
  }

  function syncCategoryOptions() {
    const cats = Array.isArray(getCategories()) ? getCategories() : [];

    if (els.filterCategory && els.filterCategory.options !== undefined) {
      const currentValue = els.filterCategory.value || 'all';
      els.filterCategory.innerHTML = [
        '<option value="all">All Categories</option>',
        ...cats.map(
          (cat) =>
            `<option value="${escapeHtml(cat.icon_key)}">${escapeHtml(cat.name)}</option>`
        ),
      ].join('');
      const hasCurrent = Array.from(els.filterCategory.options).some(
        (opt) => opt.value === currentValue
      );
      els.filterCategory.value = hasCurrent ? currentValue : 'all';
    }

    if (els.fieldCategoryId && els.fieldCategoryId.options !== undefined) {
      const currentCatId = els.fieldCategoryId.value;
      els.fieldCategoryId.innerHTML = cats
        .map(
          (cat) =>
            `<option value="${escapeHtml(cat.category_id)}">${escapeHtml(cat.name)}</option>`
        )
        .join('');
      if (currentCatId) {
        els.fieldCategoryId.value = currentCatId;
      }
    }
  }

  function renderKpis() {
    const kpis = computeAdminKpis(adminState.facilities);
    if (els.kpiTotal) els.kpiTotal.textContent = String(kpis.total);
    if (els.kpiOperational) els.kpiOperational.textContent = String(kpis.operational);
    if (els.kpiMaintenance) els.kpiMaintenance.textContent = String(kpis.maintenance);
    if (els.kpiInactive) els.kpiInactive.textContent = String(kpis.inactive);
  }

  function renderTable() {
    if (!els.tableBody) return;
    if (els.tableLoading) els.tableLoading.hidden = !adminState.isLoading;

    const rows = filterAdminFacilities(adminState.facilities, adminState.filters);
    const hasFilters =
      Boolean(String(adminState.filters.q ?? '').trim()) ||
      adminState.filters.category !== 'all' ||
      adminState.filters.status !== 'all';

    if (rows.length === 0) {
      els.tableBody.innerHTML = '';
      if (els.tableEmpty) els.tableEmpty.hidden = adminState.isLoading;
      if (els.tableEmptyText) {
        els.tableEmptyText.textContent = hasFilters
          ? 'No facilities match the active search or filters.'
          : 'No facilities recorded yet.';
      }
      if (els.resetFiltersBtn) {
        els.resetFiltersBtn.hidden = !hasFilters || adminState.isLoading;
      }
      return;
    }

    if (els.tableEmpty) els.tableEmpty.hidden = true;
    if (els.resetFiltersBtn) els.resetFiltersBtn.hidden = true;

    els.tableBody.innerHTML = rows
      .map((item) => {
        const meta = getCategoryPinMeta(item.icon_key);
        const normalizedStatus = normalizeFacilityStatus(item.status);
        const statusClass = getStatusBadgeClass(normalizedStatus);
        const statusLabel = formatStatusLabel(normalizedStatus);
        const verified = formatVerificationTimestamp(item.last_verified_at);
        const locationParts = [item.building, item.floor].filter(Boolean);
        const locationText = locationParts.length > 0 ? locationParts.join(' · ') : 'FCSIT Campus';
        const isInactive = normalizedStatus === 'inactive';

        return `
          <tr data-facility-id="${escapeHtml(item.facility_id)}">
            <td data-label="ID"><span class="detail-id-pill">#${escapeHtml(item.facility_id)}</span></td>
            <td data-label="Facility">
              <div class="admin-facility-name">${escapeHtml(item.name)}</div>
              <div class="admin-facility-hours">${escapeHtml(item.opening_hours || 'Hours not listed')}</div>
            </td>
            <td data-label="Category">
              <span class="admin-cat-badge" style="color:${meta.textColor};background:${meta.bgTint};border-color:${meta.borderTint};">
                ${escapeHtml(item.category_name || meta.label)}
              </span>
            </td>
            <td data-label="Location">${escapeHtml(locationText)}</td>
            <td data-label="Status"><span class="state-pill ${statusClass}">${escapeHtml(statusLabel)}</span></td>
            <td data-label="Verified"><span class="${verified.isVerified ? 'verified-ts' : 'unverified-ts'}">${escapeHtml(verified.text)}</span></td>
            <td data-label="Actions">
              <div class="admin-row-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-xs"
                  data-admin-action="edit"
                  data-facility-id="${escapeHtml(item.facility_id)}"
                >
                  Edit
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-xs"
                  data-admin-action="delete"
                  data-facility-id="${escapeHtml(item.facility_id)}"
                  ${isInactive ? 'disabled title="Already inactive"' : ''}
                >
                  ${isInactive ? 'Inactive' : 'Deactivate'}
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderAll() {
    renderAuthState();
    syncCategoryOptions();
    renderKpis();
    renderTable();
  }

  function openLoginModal(message = '') {
    if (!els.loginModal) return;
    if (els.loginEmail) els.loginEmail.value = DEMO_ADMIN_EMAIL;
    if (els.loginPassword) els.loginPassword.value = DEMO_ADMIN_PASSWORD;
    setBanner(els.loginError, message, message ? 'error' : 'info');
    els.loginModal.hidden = false;
    els.loginEmail?.focus?.();
  }

  function closeLoginModal() {
    if (!els.loginModal) return;
    els.loginModal.hidden = true;
    if (els.loginPassword) els.loginPassword.value = '';
    setBanner(els.loginError, '');
  }

  function renderEditVerificationState(facility, { justVerified = false } = {}) {
    const verified = formatVerificationTimestamp(facility?.last_verified_at);
    if (els.facilityVerifyBox) {
      els.facilityVerifyBox.className = `admin-verify-box ${
        verified.isVerified ? 'is-verified' : 'is-unverified'
      }`;
    }
    if (els.facilityVerifiedStatus) {
      const byText =
        verified.isVerified && facility?.last_verified_by
          ? ` · by ${facility.last_verified_by}`
          : '';
      els.facilityVerifiedStatus.textContent = `${verified.text}${byText}`;
    }
    if (els.facilityVerifyHint) {
      els.facilityVerifyHint.textContent = justVerified
        ? 'Verified just now — server timestamp saved.'
        : 'Stamps server UTC time only when you click Verify Now.';
    }
  }

  function openFacilityModal(mode, facility = null) {
    if (!els.facilityModal) return;
    syncCategoryOptions();
    setBanner(els.facilityError, '');

    const isEdit = mode === 'edit' && facility !== null;
    adminState.editingFacilityId = isEdit ? facility.facility_id : null;

    if (els.facilityModalTitle) {
      els.facilityModalTitle.textContent = isEdit
        ? `Edit Facility #${facility.facility_id}`
        : 'Add New Facility';
    }
    if (els.facilitySubmitBtn) {
      els.facilitySubmitBtn.textContent = isEdit ? 'Save Changes' : 'Create Facility';
    }
    if (els.facilityVerifyBox) {
      els.facilityVerifyBox.hidden = !isEdit;
    }
    renderEditVerificationState(isEdit ? facility : null);
    if (els.facilityVerifyBtn) {
      const isOfflinePreview = adminState.dataSource !== 'api';
      els.facilityVerifyBtn.disabled = !isEdit || isOfflinePreview;
      els.facilityVerifyBtn.title = isOfflinePreview
        ? 'Verification requires the live backend API'
        : '';
    }

    if (els.fieldCategoryId) {
      const fallbackCat = getCategories()[0]?.category_id ?? 1;
      els.fieldCategoryId.value = String(isEdit ? facility.category_id : fallbackCat);
    }
    if (els.fieldName) els.fieldName.value = isEdit ? String(facility.name ?? '') : '';
    if (els.fieldBuilding) els.fieldBuilding.value = isEdit ? String(facility.building ?? '') : '';
    if (els.fieldFloor) els.fieldFloor.value = isEdit ? String(facility.floor ?? '') : '';
    if (els.fieldLat) {
      els.fieldLat.value = isEdit
        ? String(facility.latitude ?? defaultCenter[0])
        : String(defaultCenter[0]);
    }
    if (els.fieldLng) {
      els.fieldLng.value = isEdit
        ? String(facility.longitude ?? defaultCenter[1])
        : String(defaultCenter[1]);
    }
    if (els.fieldHours) {
      els.fieldHours.value = isEdit ? String(facility.opening_hours ?? '') : '07:00 – 22:00';
    }
    if (els.fieldStatus) {
      els.fieldStatus.value = isEdit
        ? normalizeFacilityStatus(facility.status)
        : ADMIN_FACILITY_STATUSES[0];
    }

    els.facilityModal.hidden = false;
    els.fieldName?.focus?.();
  }

  function closeFacilityModal() {
    if (!els.facilityModal) return;
    els.facilityModal.hidden = true;
    adminState.editingFacilityId = null;
    setBanner(els.facilityError, '');
  }

  function openDeleteModal(facility) {
    if (!els.deleteModal || !facility) return;
    adminState.deletingFacility = facility;
    setBanner(els.deleteError, '');
    if (els.deleteTargetLabel) {
      els.deleteTargetLabel.textContent = `#${facility.facility_id} · ${facility.name}`;
    }
    els.deleteModal.hidden = false;
    els.confirmDeleteBtn?.focus?.();
  }

  function closeDeleteModal() {
    if (!els.deleteModal) return;
    els.deleteModal.hidden = true;
    adminState.deletingFacility = null;
    setBanner(els.deleteError, '');
  }

  function handleUnauthorized(message = 'Your admin session expired or was revoked. Please sign in again.') {
    setSession(null);
    closeExtraModal?.();
    closeFacilityModal();
    closeDeleteModal();
    renderAuthState();
    onSessionCleared?.();
    openLoginModal(message);
  }

  async function loadFacilities() {
    adminState.isLoading = true;
    if (els.tableLoading) els.tableLoading.hidden = false;
    if (els.tableEmpty) els.tableEmpty.hidden = true;
    if (els.refreshBtn) {
      els.refreshBtn.disabled = true;
      els.refreshBtn.textContent = 'Refreshing...';
    }
    try {
      const records = await fetchFacilities({ baseUrl: apiBaseUrl, status: 'all' });
      adminState.facilities = records;
      adminState.dataSource = 'api';
    } catch {
      const fallback = getFallbackFacilities();
      adminState.facilities = Array.isArray(fallback) ? [...fallback] : [];
      adminState.dataSource = 'preview';
      setBanner(
        els.feedbackBanner,
        'Backend API unavailable — showing offline preview records (CRUD actions require the live server).',
        'warning'
      );
    } finally {
      adminState.isLoading = false;
      if (els.tableLoading) els.tableLoading.hidden = true;
      if (els.refreshBtn) {
        els.refreshBtn.disabled = false;
        els.refreshBtn.textContent = 'Refresh';
      }
      renderAll();
    }
  }

  async function activate() {
    renderAuthState();
    setActiveTab(adminState.activeTab);

    if (!adminState.session?.accessToken) {
      openLoginModal();
      return false;
    }

    if (!adminState.session.verified) {
      try {
        const me = await fetchAdminMe({
          baseUrl: apiBaseUrl,
          token: adminState.session.accessToken,
        });
        adminState.session = {
          ...adminState.session,
          user: me.user,
          verified: true,
        };
        writeStoredSession(storage, adminState.session);
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) {
          handleUnauthorized('Session expired. Please sign in with your admin account.');
          return false;
        }
        handleUnauthorized(
          error?.message || 'Unable to verify admin session with backend. Please sign in.'
        );
        return false;
      }
    }

    renderAuthState();
    await loadFacilities();
    await onAuthenticated?.();
    return true;
  }

  async function handleLoginSubmit(event) {
    event?.preventDefault?.();
    if (adminState.isSubmitting) return;

    const email = els.loginEmail?.value ?? '';
    const password = els.loginPassword?.value ?? '';
    adminState.isSubmitting = true;
    if (els.loginSubmitBtn) els.loginSubmitBtn.disabled = true;
    setBanner(els.loginError, '');

    try {
      const result = await loginAdmin({ baseUrl: apiBaseUrl, email, password });
      const expiresAt =
        Number.isFinite(Number(result.expires_in)) && Number(result.expires_in) > 0
          ? Date.now() + Number(result.expires_in) * 1000
          : null;

      setSession({
        accessToken: result.access_token,
        user: result.user,
        expiresAt,
        verified: true,
      });

      closeLoginModal();
      setBanner(els.feedbackBanner, `Signed in as ${result.user.user_id}.`, 'success');
      renderAuthState();
      await loadFacilities();
      await onAuthenticated?.();
    } catch (error) {
      if (isNetworkError(error)) {
        await enterDemoPreview();
        return true;
      }
      setBanner(els.loginError, error?.message || 'Admin sign-in failed.', 'error');
    } finally {
      adminState.isSubmitting = false;
      if (els.loginSubmitBtn) els.loginSubmitBtn.disabled = false;
    }
  }

  async function handleLogout() {
    const token = adminState.session?.accessToken;
    setSession(null);
    closeExtraModal?.();
    closeFacilityModal();
    closeDeleteModal();
    renderAuthState();
    onSessionCleared?.();
    setBanner(els.feedbackBanner, '');

    if (token) {
      try {
        await logoutAdmin({ baseUrl: apiBaseUrl, token });
      } catch {
        // Session is already cleared client-side.
      }
    }

    openLoginModal('Signed out of admin session.');
  }

  async function handleFacilitySubmit(event) {
    event?.preventDefault?.();
    if (adminState.isSubmitting) return;

    if (!adminState.session?.accessToken) {
      handleUnauthorized();
      return;
    }

    const input = {
      category_id: els.fieldCategoryId?.value,
      name: els.fieldName?.value,
      building: els.fieldBuilding?.value,
      floor: els.fieldFloor?.value,
      latitude: els.fieldLat?.value,
      longitude: els.fieldLng?.value,
      opening_hours: els.fieldHours?.value,
      status: els.fieldStatus?.value,
    };

    adminState.isSubmitting = true;
    if (els.facilitySubmitBtn) els.facilitySubmitBtn.disabled = true;
    if (els.facilityVerifyBtn) els.facilityVerifyBtn.disabled = true;
    setBanner(els.facilityError, '');

    try {
      const editingId = adminState.editingFacilityId;
      let saved;
      if (editingId != null) {
        saved = await updateAdminFacility({
          baseUrl: apiBaseUrl,
          token: adminState.session.accessToken,
          facilityId: editingId,
          facility: input,
        });
      } else {
        saved = await createAdminFacility({
          baseUrl: apiBaseUrl,
          token: adminState.session.accessToken,
          facility: input,
        });
      }

      closeFacilityModal();
      setBanner(
        els.feedbackBanner,
        editingId != null
          ? `Updated facility #${saved.facility_id ?? editingId} (${saved.name ?? input.name}).`
          : `Created facility #${saved.facility_id ?? ''} (${saved.name ?? input.name}).`.trim(),
        'success'
      );
      await loadFacilities();
      await onFacilitiesMutated?.();
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        handleUnauthorized();
        return;
      }
      setBanner(els.facilityError, error?.message || 'Unable to save facility.', 'error');
    } finally {
      adminState.isSubmitting = false;
      if (els.facilitySubmitBtn) els.facilitySubmitBtn.disabled = false;
      if (els.facilityVerifyBtn) {
        els.facilityVerifyBtn.disabled =
          adminState.editingFacilityId == null || adminState.dataSource !== 'api';
      }
    }
  }

  async function handleVerifyFacility() {
    const editingId = adminState.editingFacilityId;
    if (editingId == null || adminState.isSubmitting) return;

    if (!adminState.session?.accessToken) {
      handleUnauthorized();
      return;
    }

    if (adminState.dataSource !== 'api') {
      setBanner(els.facilityError, 'Verification requires the live backend API.', 'warning');
      return;
    }

    adminState.isSubmitting = true;
    const originalVerifyLabel = els.facilityVerifyBtn?.textContent;
    if (els.facilityVerifyBtn) {
      els.facilityVerifyBtn.disabled = true;
      els.facilityVerifyBtn.textContent = 'Verifying...';
    }
    if (els.facilitySubmitBtn) els.facilitySubmitBtn.disabled = true;
    setBanner(els.facilityError, '');

    try {
      const verified = await verifyAdminFacility({
        baseUrl: apiBaseUrl,
        token: adminState.session.accessToken,
        facilityId: editingId,
      });

      adminState.facilities = adminState.facilities.map((item) =>
        String(item.facility_id) === String(editingId)
          ? { ...item, ...verified }
          : item
      );
      renderEditVerificationState(verified, { justVerified: true });
      renderTable();

      const formatted = formatVerificationTimestamp(verified.last_verified_at);
      setBanner(
        els.feedbackBanner,
        `Verified facility #${verified.facility_id ?? editingId} (${verified.name ?? ''}) at ${formatted.text}.`,
        'success'
      );

      await loadFacilities();
      await onFacilitiesMutated?.();
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        handleUnauthorized();
        return;
      }
      setBanner(els.facilityError, error?.message || 'Unable to verify facility.', 'error');
    } finally {
      adminState.isSubmitting = false;
      if (els.facilitySubmitBtn) els.facilitySubmitBtn.disabled = false;
      if (els.facilityVerifyBtn) {
        els.facilityVerifyBtn.textContent = originalVerifyLabel || '✓ Verify Now';
        els.facilityVerifyBtn.disabled =
          adminState.editingFacilityId == null || adminState.dataSource !== 'api';
      }
    }
  }

  async function handleDeleteConfirm() {
    const target = adminState.deletingFacility;
    if (!target || adminState.isSubmitting) return;

    if (!adminState.session?.accessToken) {
      handleUnauthorized();
      return;
    }

    adminState.isSubmitting = true;
    if (els.confirmDeleteBtn) els.confirmDeleteBtn.disabled = true;
    setBanner(els.deleteError, '');

    try {
      await softDeleteAdminFacility({
        baseUrl: apiBaseUrl,
        token: adminState.session.accessToken,
        facilityId: target.facility_id,
      });

      closeDeleteModal();
      setBanner(
        els.feedbackBanner,
        `Facility #${target.facility_id} (${target.name}) marked inactive.`,
        'success'
      );
      await loadFacilities();
      await onFacilitiesMutated?.();
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        handleUnauthorized();
        return;
      }
      setBanner(els.deleteError, error?.message || 'Unable to deactivate facility.', 'error');
    } finally {
      adminState.isSubmitting = false;
      if (els.confirmDeleteBtn) els.confirmDeleteBtn.disabled = false;
    }
  }

  function findFacility(facilityId) {
    return (
      adminState.facilities.find((item) => String(item.facility_id) === String(facilityId)) ?? null
    );
  }

  function bindModalBackdropClose(modalEl, closeFn) {
    modalEl?.addEventListener?.('click', (event) => {
      if (event.target === modalEl) {
        closeFn();
      }
    });
  }

  async function enterDemoPreview() {
    const fallback = getFallbackFacilities();
    adminState.session = {
      accessToken: 'demo-preview',
      user: { user_id: 'demo-admin', email: DEMO_ADMIN_EMAIL, role: 'admin' },
      expiresAt: null,
      verified: true,
      isDemoPreview: true,
    };
    adminState.facilities = Array.isArray(fallback) ? [...fallback] : [];
    adminState.dataSource = 'preview';
    closeLoginModal();
    setBanner(
      els.feedbackBanner,
      'Prototype preview mode — showing sample FCSIT facilities & demo review queue.',
      'warning'
    );
    renderAuthState();
    renderAll();
    await onAuthenticated?.();
    return true;
  }

  // Bind UI event listeners
  els.openLoginBtn?.addEventListener?.('click', () => openLoginModal());
  els.gateLoginBtn?.addEventListener?.('click', () => openLoginModal());
  els.logoutBtn?.addEventListener?.('click', () => handleLogout());
  els.loginCloseBtn?.addEventListener?.('click', () => closeLoginModal());
  els.loginCancelBtn?.addEventListener?.('click', () => closeLoginModal());
  els.loginForm?.addEventListener?.('submit', handleLoginSubmit);
  bindModalBackdropClose(els.loginModal, closeLoginModal);

  els.addFacilityBtn?.addEventListener?.('click', () => openFacilityModal('create'));
  els.refreshBtn?.addEventListener?.('click', () => loadFacilities());
  els.facilityCloseBtn?.addEventListener?.('click', () => closeFacilityModal());
  els.facilityCancelBtn?.addEventListener?.('click', () => closeFacilityModal());
  els.facilityForm?.addEventListener?.('submit', handleFacilitySubmit);
  els.facilityVerifyBtn?.addEventListener?.('click', handleVerifyFacility);
  bindModalBackdropClose(els.facilityModal, closeFacilityModal);

  els.deleteCloseBtn?.addEventListener?.('click', () => closeDeleteModal());
  els.deleteCancelBtn?.addEventListener?.('click', () => closeDeleteModal());
  els.confirmDeleteBtn?.addEventListener?.('click', handleDeleteConfirm);
  bindModalBackdropClose(els.deleteModal, closeDeleteModal);

  els.searchInput?.addEventListener?.('input', (event) => {
    adminState.filters.q = event.target?.value ?? '';
    renderTable();
  });

  els.filterCategory?.addEventListener?.('change', (event) => {
    adminState.filters.category = event.target?.value || 'all';
    renderTable();
  });

  els.filterStatus?.addEventListener?.('change', (event) => {
    adminState.filters.status = event.target?.value || 'all';
    renderTable();
  });

  els.resetFiltersBtn?.addEventListener?.('click', () => {
    adminState.filters.q = '';
    adminState.filters.category = 'all';
    adminState.filters.status = 'all';
    if (els.searchInput) els.searchInput.value = '';
    if (els.filterCategory) els.filterCategory.value = 'all';
    if (els.filterStatus) els.filterStatus.value = 'all';
    renderTable();
  });

  if (els.subTabButtons) {
    Array.from(els.subTabButtons).forEach((btn) => {
      btn.addEventListener?.('click', () => {
        setActiveTab(btn.dataset?.adminTab);
      });
    });
  }

  els.tableBody?.addEventListener?.('click', (event) => {
    const actionBtn = event.target?.closest?.('[data-admin-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset?.adminAction;
    const facility = findFacility(actionBtn.dataset?.facilityId);
    if (!facility) return;

    if (action === 'edit') {
      openFacilityModal('edit', facility);
    } else if (action === 'delete') {
      openDeleteModal(facility);
    }
  });

  renderAuthState();

  return {
    activate,
    loadFacilities,
    openLoginModal,
    closeLoginModal,
    openFacilityModal,
    closeFacilityModal,
    openDeleteModal,
    closeDeleteModal,
    logout: handleLogout,
    handleLoginSubmit,
    handleFacilitySubmit,
    handleVerifyFacility,
    handleDeleteConfirm,
    setActiveTab,
    isAuthenticated,
    getAccessToken: () => adminState.session?.accessToken ?? '',
    handleUnauthorized,
    enterDemoPreview,
    closeTopModal() {
      if (closeExtraModal?.()) {
        return true;
      }
      if (els.deleteModal && !els.deleteModal.hidden) {
        closeDeleteModal();
        return true;
      }
      if (els.facilityModal && !els.facilityModal.hidden) {
        closeFacilityModal();
        return true;
      }
      if (els.loginModal && !els.loginModal.hidden) {
        closeLoginModal();
        return true;
      }
      return false;
    },
    getState: () => ({
      isAuthenticated: isAuthenticated(),
      user: adminState.session?.user ?? null,
      activeTab: adminState.activeTab,
      dataSource: adminState.dataSource,
      filters: { ...adminState.filters },
      kpis: computeAdminKpis(adminState.facilities),
      facilityCount: adminState.facilities.length,
    }),
  };
}
