import { FACILIMAP_CONFIG } from './config.js';
import { createCampusMap } from './map.js';
import {
  fetchCategories,
  fetchFacilities,
  fetchFacilityById,
  sanitizeSearchQuery,
} from './api.js';
import { computeFallbackCategories, renderCategoryChips } from './filters.js';
import { createFacilityDetailModal } from './detailModal.js';
import { createAdminDashboard } from './admin.js';
import { createAdminReviewQueue } from './reviewQueue.js';
import { createReportFormController } from './reportForm.js';
import { createMyReports } from './myReports.js';
import {
  createEmbeddedReportPinMap,
  createMainMapPinPlacement,
} from './reportPin.js';
import {
  MAP_MODES,
  normalizeMapMode,
  createMapViewSwitcher,
} from './viewSwitcher.js';
import {
  renderFacilityPins,
  getCategoryPinMeta,
  getMarkerAccessibleName,
  getStatusBadgeClass,
  formatStatusLabel,
  highlightKeywordHtml,
  escapeHtml,
} from './pins.js';
import { SAMPLE_FCSIT_FACILITIES } from './sampleFacilities.js';
import { initGuidedTour } from './tour.js';

const SEARCH_DEBOUNCE_MS = 220;

const state = {
  activeView: 'map',
  mapMode: MAP_MODES.TWO_D,
  activeCategory: 'all',
  searchQuery: '',
  sheetExpanded: false,
  categories: computeFallbackCategories(FACILIMAP_CONFIG.categories, SAMPLE_FCSIT_FACILITIES),
  categoriesSource: 'preview', // 'api' | 'preview'
  facilities: [...SAMPLE_FCSIT_FACILITIES],
  dataSource: 'preview', // 'api' | 'preview'
  isLoading: false,
  selectedFacilityId: null,
  pendingReportFacility: null,
  markersById: new Map(),
  mapController: null,
  viewSwitcher: null,
  detailModal: null,
  adminDashboard: null,
  reviewQueue: null,
  reportController: null,
  myReports: null,
  embeddedPinMap: null,
  mainPinPlacement: null,
};

let toastTimer = null;
let searchDebounceTimer = null;
let activeSearchController = null;
let activeDetailController = null;
let latestRequestSeq = 0;
let latestDetailSeq = 0;

function getElements() {
  return {
    viewSections: document.querySelectorAll('.view-section'),
    viewTargetButtons: document.querySelectorAll('[data-view-target]'),
    categoryChipsContainer: document.getElementById('category-chips'),
    searchWrap: document.querySelector('.search-wrap'),
    searchInput: document.getElementById('search-input'),
    searchSpinner: document.getElementById('search-spinner'),
    searchClearBtn: document.getElementById('search-clear-btn'),
    resetFiltersBtn: document.getElementById('btn-reset-filters'),
    resultsSummary: document.getElementById('results-summary'),
    facilityList: document.getElementById('facility-list'),
    facilityListLoading: document.getElementById('facility-list-loading'),
    emptyStateCard: document.getElementById('empty-state-card'),
    emptyTitle: document.getElementById('empty-state-title'),
    emptyDesc: document.getElementById('empty-state-desc'),
    facilityPanel: document.getElementById('facility-panel'),
    sheetToggleBtn: document.getElementById('sheet-toggle-btn'),
    sheetPeekTitle: document.getElementById('sheet-peek-title'),
    sheetPeekHint: document.querySelector('.sheet-peek-hint'),
    centerMapBtn: document.getElementById('btn-center-map'),
    locateMeBtn: document.getElementById('btn-locate-me'),
    coordsPill: document.getElementById('map-coords-pill'),
    mapToast: document.getElementById('map-toast'),
    mapFallback: document.getElementById('map-fallback'),
    modeButtons: document.querySelectorAll('.mode-switch-btn[data-map-mode]'),
    map2dStage: document.getElementById('map-2d-stage'),
    map3dStage: document.getElementById('map-3d-stage'),
    floorplan3dFrame: document.getElementById('floorplan-3d-frame'),
    map3dLoading: document.getElementById('map-3d-loading'),
    map3dFallback: document.getElementById('map-3d-fallback'),
    map3dFallbackReason: document.getElementById('map-3d-fallback-reason'),
    reload3dBtn: document.getElementById('btn-reload-3d'),
    back2dBtn: document.getElementById('btn-3d-back-2d'),
    fallbackBack2dBtn: document.getElementById('btn-3d-fallback-2d'),
    admin: {
      userBadge: document.getElementById('admin-user-badge'),
      openLoginBtn: document.getElementById('btn-admin-open-login'),
      logoutBtn: document.getElementById('btn-admin-logout'),
      authGate: document.getElementById('admin-auth-gate'),
      gateLoginBtn: document.getElementById('btn-admin-gate-login'),
      workspace: document.getElementById('admin-workspace'),
      feedbackBanner: document.getElementById('admin-feedback-banner'),
      kpiTotal: document.getElementById('kpi-total'),
      kpiOperational: document.getElementById('kpi-operational'),
      kpiMaintenance: document.getElementById('kpi-maintenance'),
      kpiInactive: document.getElementById('kpi-inactive'),
      subTabButtons: document.querySelectorAll('.admin-subtab-btn[data-admin-tab]'),
      facilitiesPanel: document.getElementById('admin-panel-facilities'),
      queuePanel: document.getElementById('admin-panel-queue'),
      searchInput: document.getElementById('admin-search-input'),
      filterCategory: document.getElementById('admin-filter-category'),
      filterStatus: document.getElementById('admin-filter-status'),
      refreshBtn: document.getElementById('btn-admin-refresh'),
      addFacilityBtn: document.getElementById('btn-admin-add-facility'),
      tableBody: document.getElementById('admin-facilities-tbody'),
      tableLoading: document.getElementById('admin-table-loading'),
      tableEmpty: document.getElementById('admin-table-empty'),
      tableEmptyText: document.getElementById('admin-table-empty-text'),
      resetFiltersBtn: document.getElementById('btn-admin-reset-filters'),
      loginModal: document.getElementById('admin-login-modal'),
      loginForm: document.getElementById('admin-login-form'),
      loginError: document.getElementById('admin-login-error'),
      loginEmail: document.getElementById('admin-login-email'),
      loginPassword: document.getElementById('admin-login-password'),
      loginCloseBtn: document.getElementById('admin-login-close-btn'),
      loginCancelBtn: document.getElementById('admin-login-cancel-btn'),
      loginSubmitBtn: document.getElementById('admin-login-submit-btn'),
      facilityModal: document.getElementById('admin-facility-modal'),
      facilityModalTitle: document.getElementById('admin-facility-modal-title'),
      facilityForm: document.getElementById('admin-facility-form'),
      facilityError: document.getElementById('admin-facility-error'),
      fieldName: document.getElementById('admin-field-name'),
      fieldCategoryId: document.getElementById('admin-field-category'),
      fieldStatus: document.getElementById('admin-field-status'),
      fieldBuilding: document.getElementById('admin-field-building'),
      fieldFloor: document.getElementById('admin-field-floor'),
      fieldLat: document.getElementById('admin-field-lat'),
      fieldLng: document.getElementById('admin-field-lng'),
      fieldHours: document.getElementById('admin-field-hours'),
      facilityCloseBtn: document.getElementById('admin-facility-close-btn'),
      facilityCancelBtn: document.getElementById('admin-facility-cancel-btn'),
      facilitySubmitBtn: document.getElementById('admin-facility-submit-btn'),
      facilityVerifyBox: document.getElementById('admin-facility-verify-box'),
      facilityVerifiedStatus: document.getElementById('admin-facility-verified-status'),
      facilityVerifyHint: document.getElementById('admin-facility-verify-hint'),
      facilityVerifyBtn: document.getElementById('admin-facility-verify-btn'),
      deleteModal: document.getElementById('admin-delete-modal'),
      deleteError: document.getElementById('admin-delete-error'),
      deleteTargetLabel: document.getElementById('admin-delete-target'),
      deleteCloseBtn: document.getElementById('admin-delete-close-btn'),
      deleteCancelBtn: document.getElementById('admin-delete-cancel-btn'),
      confirmDeleteBtn: document.getElementById('btn-confirm-delete-facility'),
    },
    adminQueue: {
      tabBadge: document.getElementById('admin-queue-badge'),
      feedbackBanner: document.getElementById('admin-queue-feedback'),
      countPending: document.getElementById('queue-count-pending'),
      countInReview: document.getElementById('queue-count-in-review'),
      countResolved: document.getElementById('queue-count-resolved'),
      countRejected: document.getElementById('queue-count-rejected'),
      searchInput: document.getElementById('admin-queue-search'),
      statusFilter: document.getElementById('admin-queue-status-filter'),
      refreshBtn: document.getElementById('btn-admin-queue-refresh'),
      listEl: document.getElementById('admin-queue-list'),
      emptyEl: document.getElementById('admin-queue-empty'),
      photoModal: document.getElementById('admin-photo-modal'),
      photoTitle: document.getElementById('admin-photo-title'),
      photoCloseBtn: document.getElementById('admin-photo-close-btn'),
      photoDoneBtn: document.getElementById('admin-photo-done-btn'),
      photoLoading: document.getElementById('admin-photo-loading'),
      photoError: document.getElementById('admin-photo-error'),
      photoImg: document.getElementById('admin-photo-img'),
      photoCaption: document.getElementById('admin-photo-caption'),
    },
    report: {
      form: document.getElementById('report-form'),
      tokenBadge: document.getElementById('report-token-badge'),
      feedbackBanner: document.getElementById('report-feedback-banner'),
      facilitySelect: document.getElementById('report-facility-select'),
      locationField: document.getElementById('report-location-field'),
      customLocationInput: document.getElementById('report-custom-location'),
      descriptionInput: document.getElementById('report-description'),
      descCounter: document.getElementById('report-desc-counter'),
      latInput: document.getElementById('report-lat-input'),
      lngInput: document.getElementById('report-lng-input'),
      pinCoordHint: document.getElementById('report-pin-coord-hint'),
      gpsBtn: document.getElementById('btn-report-gps'),
      resetCoordsBtn: document.getElementById('btn-report-reset-coords'),
      pickOnMainMapBtn: document.getElementById('btn-pick-on-full-map'),
      pinMap: document.getElementById('report-pin-map'),
      pinFallback: document.getElementById('report-pin-fallback'),
      photoInput: document.getElementById('report-photo-input'),
      photoError: document.getElementById('report-photo-error'),
      photoPreviewWrap: document.getElementById('report-photo-preview-wrap'),
      photoPreviewImg: document.getElementById('report-photo-preview-img'),
      photoMeta: document.getElementById('report-photo-meta'),
      photoClearBtn: document.getElementById('btn-report-photo-clear'),
      pdpaConsent: document.getElementById('report-pdpa-consent'),
      submitBtn: document.getElementById('btn-submit-report'),
      recentList: document.getElementById('report-recent-list'),
      recentEmpty: document.getElementById('report-recent-empty'),
    },
    myReports: {
      list: document.getElementById('my-reports-list'),
      filter: document.getElementById('my-reports-filter'),
      refresh: document.getElementById('my-reports-refresh'),
      feedback: document.getElementById('my-reports-feedback'),
    },
    pinPlacement: {
      barEl: document.getElementById('pin-placement-bar'),
      titleEl: document.getElementById('pin-placement-title'),
      coordsEl: document.getElementById('pin-placement-coords'),
      confirmBtn: document.getElementById('btn-pin-confirm'),
      cancelBtn: document.getElementById('btn-pin-cancel'),
    },
    facilityModal: document.getElementById('facility-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalHeaderMeta: document.getElementById('modal-header-meta'),
    modalBody: document.getElementById('modal-body'),
    modalFooter: document.getElementById('modal-footer'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    reportContextBanner: document.getElementById('report-context-banner'),
    statusPill: document.getElementById('status-pill'),
    statusPillText: document.getElementById('status-pill-text'),
  };
}

function showMapToast(els, message) {
  if (!els.mapToast) return;
  els.mapToast.textContent = message;
  els.mapToast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.mapToast.hidden = true;
  }, 2800);
}

function updateCoordsReadout(els, viewport) {
  if (!els.coordsPill || !viewport) return;
  els.coordsPill.textContent = `${viewport.lat.toFixed(4)}, ${viewport.lng.toFixed(4)} · Z${viewport.zoom}`;
}

function updateConnectionPill(els) {
  if (!els.statusPill || !els.statusPillText) return;
  if (!state.mapController && state.mapMode === MAP_MODES.TWO_D) {
    els.statusPill.classList.add('is-fallback');
    els.statusPillText.textContent = 'Map Offline';
    return;
  }
  const mapTag = state.mapMode === MAP_MODES.THREE_D ? '3D' : 'OSM';
  if (state.dataSource === 'api') {
    els.statusPill.classList.remove('is-fallback');
    els.statusPillText.textContent = `Live API · ${mapTag}`;
  } else {
    els.statusPill.classList.add('is-fallback');
    els.statusPillText.textContent = `Preview · ${mapTag}`;
  }
}

function syncUrlQueryParam(key, value) {
  if (!window.history?.replaceState) return;
  const url = new URL(window.location.href);
  if (value != null && String(value).trim() !== '') {
    url.searchParams.set(key, String(value));
  } else {
    url.searchParams.delete(key);
  }
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}

function getActiveCategoryLabel() {
  if (state.activeCategory === 'all') return '';
  const match = state.categories.find((cat) => cat.icon_key === state.activeCategory);
  return match?.name || getCategoryPinMeta(state.activeCategory).label;
}

function renderChips(els) {
  renderCategoryChips(els.categoryChipsContainer, state.categories, {
    activeCategory: state.activeCategory,
    onSelect: (nextCategory) => setActiveCategory(nextCategory, els),
  });
}

function filterPreviewFacilities(facilities, { q, category }) {
  const cleanQ = sanitizeSearchQuery(q).toLowerCase();
  return facilities.filter((item) => {
    if (category !== 'all' && item.icon_key !== category) {
      return false;
    }
    if (!cleanQ) return true;
    const haystack = [item.name, item.building, item.floor, item.category_name]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(cleanQ);
  });
}

function getVisibleFacilities() {
  if (state.dataSource === 'api') {
    return state.facilities;
  }
  return filterPreviewFacilities(state.facilities, {
    q: state.searchQuery,
    category: state.activeCategory,
  });
}

function findFacilityById(facilityId) {
  const targetId = String(facilityId ?? '');
  return (
    state.facilities.find((item) => String(item.facility_id) === targetId) ??
    SAMPLE_FCSIT_FACILITIES.find((item) => String(item.facility_id) === targetId) ??
    null
  );
}

function updateReportContextBanner(els) {
  if (!els.reportContextBanner) return;
  const target = state.pendingReportFacility;
  if (!target) {
    els.reportContextBanner.hidden = true;
    els.reportContextBanner.textContent = '';
    return;
  }
  const lat = Number(target.latitude);
  const lng = Number(target.longitude);
  const coords = Number.isFinite(lat) && Number.isFinite(lng)
    ? ` (${lat.toFixed(4)}, ${lng.toFixed(4)})`
    : '';
  els.reportContextBanner.textContent = `Pre-filled Facility #${target.facility_id}: ${getMarkerAccessibleName(target)}${coords}`;
  els.reportContextBanner.hidden = false;
}

async function openFacilityDetails(facilityOrId, els) {
  if (!state.detailModal) return;

  const isObj = typeof facilityOrId === 'object' && facilityOrId !== null;
  const facilityId = isObj ? facilityOrId.facility_id : facilityOrId;
  const preview = isObj ? facilityOrId : findFacilityById(facilityId);

  if (activeDetailController) {
    activeDetailController.abort();
  }
  const controller = new AbortController();
  activeDetailController = controller;
  const detailSeq = ++latestDetailSeq;

  syncUrlQueryParam('facility', facilityId);
  state.detailModal.openLoading(preview, facilityId);

  try {
    const fresh = await fetchFacilityById({
      baseUrl: FACILIMAP_CONFIG.apiBaseUrl,
      facilityId,
      signal: controller.signal,
    });
    if (detailSeq !== latestDetailSeq) return;
    state.detailModal.render(fresh);
  } catch (error) {
    if (error?.name === 'AbortError' || detailSeq !== latestDetailSeq) return;

    if (error?.status === 404 || error?.status === 400) {
      state.detailModal.renderError(error.message);
      return;
    }

    if (preview) {
      state.detailModal.render(preview, {
        notice: 'Showing cached preview (live backend API unavailable).',
      });
    } else {
      state.detailModal.renderError(error?.message || 'Unable to load facility details.');
    }
  } finally {
    if (detailSeq === latestDetailSeq) {
      activeDetailController = null;
    }
  }
}

function renderFacilityCards(visible, els) {
  if (!els.facilityList || !els.emptyStateCard) return;

  els.facilityList.querySelectorAll('.facility-card').forEach((node) => node.remove());

  if (visible.length === 0) {
    els.emptyStateCard.hidden = state.isLoading;
    return;
  }

  els.emptyStateCard.hidden = true;
  const cleanQuery = sanitizeSearchQuery(state.searchQuery);
  const fragment = document.createDocumentFragment();

  visible.forEach((facility) => {
    const meta = getCategoryPinMeta(facility.icon_key);
    const statusText = formatStatusLabel(facility.status);
    const statusClass = getStatusBadgeClass(facility.status);
    const isSelected =
      state.selectedFacilityId != null && String(facility.facility_id) === String(state.selectedFacilityId);

    const card = document.createElement('div');
    card.role = 'button';
    card.tabIndex = 0;
    card.className = `facility-card${isSelected ? ' is-selected' : ''}`;
    card.dataset.facilityId = String(facility.facility_id);

    const nameHtml = highlightKeywordHtml(getMarkerAccessibleName(facility), cleanQuery);
    const locationText = [facility.building, facility.floor].filter(Boolean).join(' · ');
    const locationHtml = highlightKeywordHtml(locationText, cleanQuery);
    const catHtml = highlightKeywordHtml(facility.category_name || meta.label, cleanQuery);

    card.innerHTML = `
      <div class="facility-card-top">
        <span class="facility-card-name">${nameHtml}</span>
        <span class="state-pill ${statusClass}">${escapeHtml(statusText)}</span>
      </div>
      <div class="facility-card-cat" style="color:${meta.textColor};">
        ${meta.svg}
        <span>${catHtml}</span>
      </div>
      <div class="facility-card-meta">
        <span>${locationHtml}</span>
        <span>${escapeHtml(facility.opening_hours || '07:00 – 22:00')} &middot; Verified ${escapeHtml(facility.last_verified_at || 'Pending')}</span>
      </div>
      <div class="facility-card-foot">
        <button type="button" class="card-details-link">View Details &rarr;</button>
      </div>
    `;

    card.addEventListener('click', () => selectFacility(facility.facility_id, els));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectFacility(facility.facility_id, els);
      }
    });
    card.querySelector('.card-details-link')?.addEventListener('click', (event) => {
      event.stopPropagation();
      openFacilityDetails(facility, els);
    });

    fragment.appendChild(card);
  });

  els.facilityList.prepend(fragment);
}

function renderFacilities(els) {
  const visible = getVisibleFacilities();
  const cleanQuery = sanitizeSearchQuery(state.searchQuery);
  const activeCatLabel = getActiveCategoryLabel();
  const hasFilter = state.activeCategory !== 'all' || cleanQuery.length > 0;

  if (els.searchClearBtn) {
    els.searchClearBtn.hidden = state.searchQuery.length === 0;
  }
  if (els.resetFiltersBtn) {
    els.resetFiltersBtn.hidden = !hasFilter;
  }
  if (els.searchWrap) {
    els.searchWrap.classList.toggle('is-loading', state.isLoading);
  }
  if (els.searchSpinner) {
    els.searchSpinner.hidden = !state.isLoading;
  }
  if (els.facilityListLoading) {
    els.facilityListLoading.hidden = !state.isLoading;
  }

  if (els.resultsSummary) {
    const noun = visible.length === 1 ? 'facility' : 'facilities';
    if (state.isLoading) {
      els.resultsSummary.textContent = cleanQuery
        ? `Searching for "${cleanQuery}"...`
        : 'Loading FCSIT facilities...';
    } else if (activeCatLabel && cleanQuery) {
      els.resultsSummary.textContent = `Showing ${visible.length} ${activeCatLabel} ${noun} for "${cleanQuery}"`;
    } else if (activeCatLabel) {
      els.resultsSummary.textContent = `Showing ${visible.length} ${activeCatLabel} ${noun}`;
    } else if (cleanQuery) {
      els.resultsSummary.textContent = `Showing ${visible.length} ${noun} for "${cleanQuery}"`;
    } else {
      const sourceLabel = state.dataSource === 'api' ? 'FCSIT' : 'FCSIT preview';
      els.resultsSummary.textContent = `Showing ${visible.length} ${sourceLabel} ${noun}`;
    }
  }

  if (els.sheetPeekTitle) {
    els.sheetPeekTitle.textContent = activeCatLabel
      ? `${visible.length} ${activeCatLabel}`
      : `${visible.length} Facilities near FCSIT`;
  }

  if (els.emptyTitle && els.emptyDesc) {
    if (cleanQuery && visible.length === 0) {
      els.emptyTitle.textContent = `No facilities match "${cleanQuery}"`;
      els.emptyDesc.textContent = 'Try another facility name, building, floor, or reset active filters.';
    } else if (hasFilter && visible.length === 0) {
      els.emptyTitle.textContent = `No ${activeCatLabel || 'matching'} facilities found`;
      els.emptyDesc.textContent = 'Clear search keywords or switch category filter.';
    } else {
      els.emptyTitle.textContent = 'No facilities loaded yet';
      els.emptyDesc.textContent = 'Waiting for facility coordinates.';
    }
  }

  renderFacilityCards(visible, els);
  updateConnectionPill(els);
  state.reportController?.syncFacilityOptions();

  if (state.mapMode === MAP_MODES.THREE_D) {
    syncFacilitiesTo3D();
  }

  if (state.mapController?.facilityLayer) {
    state.markersById = renderFacilityPins(state.mapController.facilityLayer, visible, {
      selectedFacilityId: state.selectedFacilityId,
      onSelect: (id, meta) => selectFacility(id, els, meta),
      onOpenDetails: (facility) => openFacilityDetails(facility, els),
    });
  }
}

async function loadCategoriesFromApi(els) {
  try {
    const categories = await fetchCategories({ baseUrl: FACILIMAP_CONFIG.apiBaseUrl });
    state.categories = categories;
    state.categoriesSource = 'api';
    renderChips(els);
    renderFacilities(els);
  } catch {
    // Retain computed fallback categories when backend API is unavailable.
  }
}

async function loadFacilitiesFromApi(els) {
  if (activeSearchController) {
    activeSearchController.abort();
  }

  const controller = new AbortController();
  activeSearchController = controller;
  const requestSeq = ++latestRequestSeq;

  state.isLoading = true;
  if (els.searchWrap) els.searchWrap.classList.add('is-loading');
  if (els.searchSpinner) els.searchSpinner.hidden = false;
  if (els.facilityListLoading) els.facilityListLoading.hidden = false;
  if (els.emptyStateCard && getVisibleFacilities().length === 0) els.emptyStateCard.hidden = true;

  try {
    const records = await fetchFacilities({
      baseUrl: FACILIMAP_CONFIG.apiBaseUrl,
      q: state.searchQuery,
      category: state.activeCategory,
      signal: controller.signal,
    });

    if (requestSeq !== latestRequestSeq) return;

    state.facilities = records;
    state.dataSource = 'api';
    if (
      state.selectedFacilityId != null &&
      !records.some((item) => String(item.facility_id) === String(state.selectedFacilityId))
    ) {
      state.selectedFacilityId = null;
    }
  } catch (error) {
    if (error?.name === 'AbortError' || requestSeq !== latestRequestSeq) {
      return;
    }
    if (state.dataSource !== 'preview') {
      state.facilities = [...SAMPLE_FCSIT_FACILITIES];
      state.dataSource = 'preview';
    }
  } finally {
    if (requestSeq === latestRequestSeq) {
      state.isLoading = false;
      activeSearchController = null;
      renderFacilities(els);
    }
  }
}

function scheduleFacilitySearch(els, { immediate = false } = {}) {
  window.clearTimeout(searchDebounceTimer);
  if (immediate) {
    loadFacilitiesFromApi(els);
    return;
  }

  if (els.searchClearBtn) {
    els.searchClearBtn.hidden = state.searchQuery.length === 0;
  }

  searchDebounceTimer = window.setTimeout(() => {
    loadFacilitiesFromApi(els);
  }, SEARCH_DEBOUNCE_MS);
}

function setActiveCategory(categoryKey, els) {
  state.activeCategory = categoryKey || 'all';
  state.selectedFacilityId = null;
  renderChips(els);
  scheduleFacilitySearch(els, { immediate: true });
}

function selectFacility(facilityId, els, { fromMarker = false } = {}) {
  state.selectedFacilityId = facilityId;
  renderFacilities(els);

  if (state.mapMode === MAP_MODES.THREE_D && state.viewSwitcher) {
    state.viewSwitcher.postTo3D({
      type: 'select-facility',
      facilityId,
      facility: findFacilityById(facilityId),
    });
  }

  const marker = state.markersById.get(String(facilityId));
  if (!marker) return;

  if (!fromMarker && state.mapController?.map) {
    state.mapController.map.panTo(marker.getLatLng(), { animate: true });
  }
  marker.openPopup();
}

function resetAllFilters(els) {
  state.activeCategory = 'all';
  state.searchQuery = '';
  state.selectedFacilityId = null;
  if (els.searchInput) els.searchInput.value = '';
  renderChips(els);
  scheduleFacilitySearch(els, { immediate: true });
}

function initCampusMap(els) {
  const controller = createCampusMap('map', FACILIMAP_CONFIG, {
    onViewportChange: (viewport) => updateCoordsReadout(els, viewport),
    onStatusMessage: (msg) => showMapToast(els, msg),
  });

  if (!controller) {
    if (els.mapFallback) els.mapFallback.hidden = false;
    updateConnectionPill(els);
    return null;
  }

  state.mapController = controller;
  return controller;
}

function switchView(viewName, els) {
  if (state.activeView === 'my-reports' && viewName !== 'my-reports') {
    state.myReports?.deactivate();
  }
  state.activeView = viewName;

  els.viewSections.forEach((section) => {
    const isTarget = section.id === `view-${viewName}`;
    section.hidden = !isTarget;
    section.classList.toggle('is-active', isTarget);
  });

  els.viewTargetButtons.forEach((btn) => {
    const isMatch = btn.dataset.viewTarget === viewName;
    if (btn.classList.contains('nav-btn') || btn.classList.contains('mobile-nav-btn')) {
      btn.classList.toggle('is-active', isMatch);
      if (isMatch) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    }
  });

  if (viewName === 'map' && state.mapMode === MAP_MODES.TWO_D && state.mapController) {
    window.requestAnimationFrame(() => state.mapController.invalidateSize());
  }

  if (viewName === 'admin') {
    state.adminDashboard?.activate();
  }

  if (viewName === 'my-reports') {
    state.myReports?.load();
  }

  if (viewName === 'report') {
    state.reportController?.syncFacilityOptions();
    if (state.embeddedPinMap?.ensureInit()) {
      const coords = state.reportController?.getCoordinates();
      if (coords) {
        state.embeddedPinMap.setPosition(coords.reported_lat, coords.reported_lng);
      }
      window.requestAnimationFrame(() => state.embeddedPinMap.invalidateSize());
    }
  }
}

function enterReportFlow(els, { facility = null, forceMainMapPick = false } = {}) {
  if (facility) {
    state.pendingReportFacility = facility;
    updateReportContextBanner(els);
    state.reportController?.prefillFacility(facility);
  }

  const wasIn3d = state.mapMode === MAP_MODES.THREE_D;
  if (forceMainMapPick) {
    switchView('map', els);
    if (wasIn3d && state.viewSwitcher) {
      state.viewSwitcher.setMode(MAP_MODES.TWO_D, { source: 'report-3d-fallback' });
      state.mapController?.invalidateSize();
    }

    const startCoords = facility
      ? { latitude: facility.latitude, longitude: facility.longitude }
      : state.reportController?.getCoordinates() ?? {
          lat: FACILIMAP_CONFIG.defaultCenter[0],
          lng: FACILIMAP_CONFIG.defaultCenter[1],
        };

    state.mainPinPlacement?.start(startCoords, { from3D: wasIn3d, facility });
    showMapToast(
      els,
      wasIn3d
        ? 'Switched from 3D to 2D pin placement — drag pin to mark issue location.'
        : 'Drag the issue pin or tap anywhere on the 2D map, then confirm.'
    );
    return;
  }

  state.mainPinPlacement?.cancel({ silent: true });
  switchView('report', els);
}

function syncFacilitiesTo3D() {
  if (!state.viewSwitcher) return false;
  return state.viewSwitcher.postTo3D({
    type: 'sync-facilities',
    facilities: state.facilities,
    activeCategory: state.activeCategory,
  });
}

function initViewSwitcher(els) {
  const switcher = createMapViewSwitcher({
    modeButtons: els.modeButtons,
    stage2d: els.map2dStage,
    stage3d: els.map3dStage,
    iframeEl: els.floorplan3dFrame,
    loadingEl: els.map3dLoading,
    fallbackEl: els.map3dFallback,
    fallbackReasonEl: els.map3dFallbackReason,
    reloadBtn: els.reload3dBtn,
    back2dBtn: els.back2dBtn,
    fallbackBack2dBtn: els.fallbackBack2dBtn,
    floorplanUrl: FACILIMAP_CONFIG.floorplan3dUrl,
    on3dLoaded: () => {
      syncFacilitiesTo3D();
    },
    onModeChange: (nextMode) => {
      state.mapMode = nextMode;
      syncUrlQueryParam('mode', nextMode === MAP_MODES.THREE_D ? MAP_MODES.THREE_D : null);
      updateConnectionPill(els);

      if (nextMode === MAP_MODES.THREE_D) {
        syncFacilitiesTo3D();
      } else if (nextMode === MAP_MODES.TWO_D && state.mapController) {
        window.requestAnimationFrame(() => state.mapController.invalidateSize());
      }
    },
    onFallback: (_reasonCode, message) => {
      showMapToast(els, message || '3D view unavailable. Switched to 2D Leaflet backup.');
    },
  });

  state.viewSwitcher = switcher;

  const initialModeParam = new URLSearchParams(window.location.search).get('mode');
  const force2d = initialModeParam !== null && normalizeMapMode(initialModeParam) === MAP_MODES.TWO_D && String(initialModeParam).trim().toLowerCase() === MAP_MODES.TWO_D;
  if (!force2d) {
    switcher.setMode(MAP_MODES.THREE_D, { source: initialModeParam ? 'url' : 'default' });
  }

  return switcher;
}

function bindEvents(els) {
  els.viewTargetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.viewTarget;
      if (!target) return;
      if (target === 'report') {
        enterReportFlow(els);
        return;
      }
      state.mainPinPlacement?.cancel({ silent: true });
      switchView(target, els);
    });
  });

  if (els.searchInput) {
    els.searchInput.addEventListener('input', (event) => {
      state.searchQuery = event.target.value;
      scheduleFacilitySearch(els, { immediate: false });
    });

    els.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        scheduleFacilitySearch(els, { immediate: true });
      } else if (event.key === 'Escape' && state.searchQuery.length > 0) {
        event.preventDefault();
        state.searchQuery = '';
        els.searchInput.value = '';
        scheduleFacilitySearch(els, { immediate: true });
      }
    });
  }

  if (els.searchClearBtn) {
    els.searchClearBtn.addEventListener('click', () => {
      state.searchQuery = '';
      if (els.searchInput) {
        els.searchInput.value = '';
        els.searchInput.focus();
      }
      scheduleFacilitySearch(els, { immediate: true });
    });
  }

  if (els.resetFiltersBtn) {
    els.resetFiltersBtn.addEventListener('click', () => resetAllFilters(els));
  }

  if (els.centerMapBtn) {
    els.centerMapBtn.addEventListener('click', () => {
      state.mapController?.centerOnFcsit();
    });
  }

  if (els.locateMeBtn) {
    els.locateMeBtn.addEventListener('click', () => {
      state.mapController?.locateUser();
    });
  }

  if (els.sheetToggleBtn && els.facilityPanel) {
    els.sheetToggleBtn.addEventListener('click', () => {
      state.sheetExpanded = !state.sheetExpanded;
      els.facilityPanel.classList.toggle('is-expanded', state.sheetExpanded);
      els.sheetToggleBtn.setAttribute('aria-expanded', String(state.sheetExpanded));
      if (els.sheetPeekHint) {
        els.sheetPeekHint.textContent = state.sheetExpanded ? 'Tap to collapse' : 'Tap to expand';
      }
      if (state.mapController) {
        window.setTimeout(() => state.mapController.invalidateSize(), 240);
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (state.mainPinPlacement?.cancel()) {
        return;
      }
      if (state.adminDashboard?.closeTopModal()) {
        return;
      }
      if (els.facilityModal && !els.facilityModal.hidden) {
        state.detailModal?.close();
        return;
      }
    }
    if (
      event.key === '/' &&
      els.searchInput &&
      state.activeView === 'map' &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
    ) {
      event.preventDefault();
      els.searchInput.focus();
    }
  });

  window.addEventListener('message', (event) => {
    const data = event?.data;
    if (!data || data.source !== 'facilimap-3d') return;
    if (data.type === '3d-ready') {
      syncFacilitiesTo3D();
    } else if (data.type === 'open-facility-details') {
      const matched = data.facilityId != null ? findFacilityById(data.facilityId) : null;
      const target =
        matched ??
        (data.facility
          ? {
              ...data.facility,
              facility_id: data.facility.liveFacilityId ?? data.facility.facility_id ?? data.facilityId,
              icon_key: data.facility.icon_key || data.facility.category,
            }
          : data.facilityId);
      if (target != null) {
        openFacilityDetails(target, els);
      }
    }
  });
}

function bootstrap() {
  const els = getElements();
  initCampusMap(els);
  initViewSwitcher(els);

  state.detailModal = createFacilityDetailModal({
    modalEl: els.facilityModal,
    titleEl: els.modalTitle,
    headerMetaEl: els.modalHeaderMeta,
    bodyEl: els.modalBody,
    footerEl: els.modalFooter,
    closeBtnEl: els.modalCloseBtn,
    onCenterMap: (facility) => {
      if (state.mapMode !== MAP_MODES.TWO_D && state.viewSwitcher) {
        state.viewSwitcher.setMode(MAP_MODES.TWO_D, { source: 'detail-center-map' });
        state.mapController?.invalidateSize();
      }
      const lat = Number(facility.latitude);
      const lng = Number(facility.longitude);
      if (state.mapController?.map && Number.isFinite(lat) && Number.isFinite(lng)) {
        state.mapController.map.setView([lat, lng], 18, { animate: true });
      }
      selectFacility(facility.facility_id, els, { fromMarker: true });
    },
    onReportIssue: (facility) => {
      enterReportFlow(els, { facility });
    },
    onClose: () => {
      activeDetailController?.abort();
      syncUrlQueryParam('facility', null);
    },
  });

  state.adminDashboard = createAdminDashboard({
    els: els.admin,
    apiBaseUrl: FACILIMAP_CONFIG.apiBaseUrl,
    getCategories: () => state.categories,
    getFallbackFacilities: () => SAMPLE_FCSIT_FACILITIES,
    defaultCenter: FACILIMAP_CONFIG.defaultCenter,
    onFacilitiesMutated: async () => {
      await Promise.all([loadCategoriesFromApi(els), loadFacilitiesFromApi(els)]);
    },
    onAuthenticated: async () => {
      await state.reviewQueue?.loadReports();
    },
    onSessionCleared: () => {
      state.reviewQueue?.reset();
    },
    onTabChange: (tabName) => {
      if (tabName === 'queue') {
        state.reviewQueue?.loadReports();
      }
    },
    closeExtraModal: () => {
      if (state.reviewQueue?.isPhotoModalOpen()) {
        state.reviewQueue.closePhotoPreview();
        return true;
      }
      return false;
    },
  });

  state.reviewQueue = createAdminReviewQueue({
    els: els.adminQueue,
    apiBaseUrl: FACILIMAP_CONFIG.apiBaseUrl,
    getAccessToken: () => state.adminDashboard?.getAccessToken() ?? '',
    onUnauthorized: () => state.adminDashboard?.handleUnauthorized(),
  });

  state.reportController = createReportFormController({
    els: els.report,
    apiBaseUrl: FACILIMAP_CONFIG.apiBaseUrl,
    getFacilities: () => state.facilities,
    defaultCenter: FACILIMAP_CONFIG.defaultCenter,
    onCoordinatesChange: (coords) => {
      state.embeddedPinMap?.setPosition(coords.reported_lat, coords.reported_lng);
    },
    onRequestMainMapPick: () => {
      enterReportFlow(els, { forceMainMapPick: true });
    },
    onReportSubmitted: () => {
      state.pendingReportFacility = null;
      updateReportContextBanner(els);
    },
  });

  if (els.myReports.list) {
    state.myReports = createMyReports({
      els: els.myReports,
      apiBaseUrl: FACILIMAP_CONFIG.apiBaseUrl,
      getReporterToken: state.reportController.getReporterToken,
    });
  }

  state.embeddedPinMap = createEmbeddedReportPinMap({
    containerEl: els.report.pinMap,
    fallbackEl: els.report.pinFallback,
    config: FACILIMAP_CONFIG,
    initialCoords: state.reportController.getCoordinates(),
    onPinMove: (lat, lng, source) => {
      const label = source === 'marker-drag' ? '2D pin dragged' : '2D map clicked';
      state.reportController?.setCoordinates(lat, lng, label, { silentCallback: true });
    },
  });

  state.mainPinPlacement = createMainMapPinPlacement({
    mapController: state.mapController,
    config: FACILIMAP_CONFIG,
    barEl: els.pinPlacement.barEl,
    titleEl: els.pinPlacement.titleEl,
    coordsEl: els.pinPlacement.coordsEl,
    confirmBtn: els.pinPlacement.confirmBtn,
    cancelBtn: els.pinPlacement.cancelBtn,
    onConfirm: (coords, meta) => {
      const label = meta?.from3D ? '2D pin (from 3D)' : '2D map pin';
      state.reportController?.setCoordinates(coords.reported_lat, coords.reported_lng, label);
      switchView('report', els);
    },
    onCancel: () => {
      showMapToast(els, 'Issue pin placement cancelled.');
    },
  });

  bindEvents(els);
  renderChips(els);
  renderFacilities(els);
  loadCategoriesFromApi(els);
  loadFacilitiesFromApi(els);

  const deepLinkedFacilityId = new URLSearchParams(window.location.search).get('facility');
  if (deepLinkedFacilityId) {
    openFacilityDetails(deepLinkedFacilityId, els);
  }

  window.FaciliMapApp = {
    config: FACILIMAP_CONFIG,
    get map() {
      return state.mapController?.map ?? null;
    },
    get facilityLayer() {
      return state.mapController?.facilityLayer ?? null;
    },
    setFacilities: (list) => {
      state.facilities = Array.isArray(list) ? list : [];
      state.categories = computeFallbackCategories(FACILIMAP_CONFIG.categories, state.facilities);
      state.dataSource = 'preview';
      state.categoriesSource = 'preview';
      state.selectedFacilityId = null;
      renderChips(els);
      renderFacilities(els);
    },
    setCategory: (categoryKey) => setActiveCategory(categoryKey, els),
    setSearchQuery: (q) => {
      state.searchQuery = String(q ?? '');
      if (els.searchInput) els.searchInput.value = state.searchQuery;
      scheduleFacilitySearch(els, { immediate: true });
    },
    openFacilityDetails: (idOrFacility) => openFacilityDetails(idOrFacility, els),
    closeFacilityDetails: () => state.detailModal?.close(),
    openAdminLogin: () => {
      switchView('admin', els);
      state.adminDashboard?.openLoginModal();
    },
    getAdminState: () => state.adminDashboard?.getState() ?? null,
    getReviewQueueState: () => state.reviewQueue?.getState() ?? null,
    getReporterToken: () => state.reportController?.getReporterToken() ?? null,
    getReportedCoordinates: () => state.reportController?.getCoordinates() ?? null,
    setReportCoordinates: (lat, lng, label) =>
      state.reportController?.setCoordinates(lat, lng, label) ?? false,
    start2dPinPlacement: (opts = {}) => enterReportFlow(els, { ...opts, forceMainMapPick: true }),
    refreshCategories: () => loadCategoriesFromApi(els),
    refreshFacilities: () => loadFacilitiesFromApi(els),
    selectFacility: (id) => selectFacility(id, els),
    setMapMode: (mode) => state.viewSwitcher?.setMode(mode, { source: 'api' }) ?? MAP_MODES.TWO_D,
    getMapMode: () => state.viewSwitcher?.getMode() ?? state.mapMode,
    centerOnFcsit: () => state.mapController?.centerOnFcsit(),
    locateUser: () => state.mapController?.locateUser(),
    getViewport: () => state.mapController?.getViewport() ?? null,
    getState: () => ({
      ...state,
      markersById: undefined,
      mapController: undefined,
      viewSwitcher: undefined,
      detailModal: undefined,
      adminDashboard: undefined,
      reviewQueue: undefined,
      reportController: undefined,
      myReports: undefined,
      embeddedPinMap: undefined,
      mainPinPlacement: undefined,
    }),
    switchView: (viewName) => switchView(viewName, els),
  };

  initGuidedTour({
    adminDashboard: state.adminDashboard,
    switchView: (viewName) => switchView(viewName, els),
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      state.adminDashboard?.closeTopModal?.();
    }
  });

  // Compact circular 3D/2D mode menu toggle
  const modeFab = document.getElementById('map-mode-fab');
  const modeMenu = document.getElementById('map-mode-menu');
  const syncModeFab = () => {
    if (!modeFab) return;
    const mode = state.viewSwitcher?.getMode?.() ?? state.mapMode;
    modeFab.textContent = mode === MAP_MODES.TWO_D ? '2D' : '3D';
  };
  if (modeFab && modeMenu) {
    syncModeFab();
    modeFab.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = modeMenu.hidden;
      modeMenu.hidden = !willOpen;
      modeFab.setAttribute('aria-expanded', String(willOpen));
    });
    modeMenu.addEventListener('click', () => {
      modeMenu.hidden = true;
      modeFab.setAttribute('aria-expanded', 'false');
      setTimeout(syncModeFab, 0);
    });
    document.addEventListener('click', (e) => {
      if (!modeMenu.hidden && !modeFab.contains(e.target) && !modeMenu.contains(e.target)) {
        modeMenu.hidden = true;
        modeFab.setAttribute('aria-expanded', 'false');
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', bootstrap);
