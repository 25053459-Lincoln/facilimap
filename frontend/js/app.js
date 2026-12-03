import { FACILIMAP_CONFIG } from './config.js';
import { createCampusMap } from './map.js';
import { fetchCategories, fetchFacilities, sanitizeSearchQuery } from './api.js';
import { computeFallbackCategories, renderCategoryChips } from './filters.js';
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

const SEARCH_DEBOUNCE_MS = 220;

const state = {
  activeView: 'map',
  activeCategory: 'all',
  searchQuery: '',
  sheetExpanded: false,
  categories: computeFallbackCategories(FACILIMAP_CONFIG.categories, SAMPLE_FCSIT_FACILITIES),
  categoriesSource: 'preview', // 'api' | 'preview'
  facilities: [...SAMPLE_FCSIT_FACILITIES],
  dataSource: 'preview', // 'api' | 'preview'
  isLoading: false,
  selectedFacilityId: null,
  markersById: new Map(),
  mapController: null,
};

let toastTimer = null;
let searchDebounceTimer = null;
let activeSearchController = null;
let latestRequestSeq = 0;

function getElements() {
  return {
    viewSections: document.querySelectorAll('.view-section'),
    viewTargetButtons: document.querySelectorAll('[data-view-target]'),
    categoryChipsContainer: document.getElementById('category-chips'),
    searchWrap: document.querySelector('.search-wrap'),
    searchInput: document.getElementById('search-input'),
    searchClearBtn: document.getElementById('search-clear-btn'),
    resetFiltersBtn: document.getElementById('btn-reset-filters'),
    resultsSummary: document.getElementById('results-summary'),
    facilityList: document.getElementById('facility-list'),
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
    facilityModal: document.getElementById('facility-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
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
  if (!state.mapController) {
    els.statusPill.classList.add('is-fallback');
    els.statusPillText.textContent = 'Map Offline';
    return;
  }
  if (state.dataSource === 'api') {
    els.statusPill.classList.remove('is-fallback');
    els.statusPillText.textContent = 'Live API · OSM';
  } else {
    els.statusPill.classList.add('is-fallback');
    els.statusPillText.textContent = 'Preview · OSM';
  }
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

function openFacilityModal(facility, els) {
  if (!els.facilityModal || !els.modalTitle || !els.modalBody) return;
  const meta = getCategoryPinMeta(facility.icon_key);
  const statusText = formatStatusLabel(facility.status);
  const statusClass = getStatusBadgeClass(facility.status);
  els.modalTitle.textContent = getMarkerAccessibleName(facility);
  els.modalBody.innerHTML = `
    <div class="facility-popup-badges" style="margin-bottom:14px;">
      <span class="cat-pill" style="background:${meta.bgTint};border-color:${meta.borderTint};color:${meta.textColor};">
        ${escapeHtml(facility.category_name || meta.label)} (${escapeHtml(meta.icon_key)})
      </span>
      <span class="state-pill ${statusClass}">${escapeHtml(statusText)}</span>
    </div>
    <div class="facility-popup-meta" style="gap:8px;font-size:0.88rem;">
      <div><strong>Building:</strong> ${escapeHtml(facility.building || 'FCSIT')}</div>
      <div><strong>Floor:</strong> ${escapeHtml(facility.floor || 'Ground')}</div>
      <div><strong>Opening Hours:</strong> ${escapeHtml(facility.opening_hours || '07:00 – 22:00')}</div>
      <div><strong>Coordinates:</strong> ${Number(facility.latitude).toFixed(5)}, ${Number(facility.longitude).toFixed(5)}</div>
      <div><strong>Last Verified:</strong> ${escapeHtml(facility.last_verified_at || 'Pending')}</div>
    </div>
  `;
  els.facilityModal.hidden = false;
}

function renderFacilityCards(visible, els) {
  if (!els.facilityList || !els.emptyStateCard) return;

  els.facilityList.querySelectorAll('.facility-card').forEach((node) => node.remove());

  if (visible.length === 0) {
    els.emptyStateCard.hidden = false;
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

    const card = document.createElement('button');
    card.type = 'button';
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
        <span>${escapeHtml(facility.opening_hours || '07:00 – 22:00')} · Verified ${escapeHtml(facility.last_verified_at || 'Pending')}</span>
      </div>
    `;

    card.addEventListener('click', () => selectFacility(facility.facility_id, els));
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

  if (state.mapController?.facilityLayer) {
    state.markersById = renderFacilityPins(state.mapController.facilityLayer, visible, {
      selectedFacilityId: state.selectedFacilityId,
      onSelect: (id, meta) => selectFacility(id, els, meta),
      onOpenDetails: (facility) => openFacilityModal(facility, els),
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

  if (viewName === 'map' && state.mapController) {
    window.requestAnimationFrame(() => state.mapController.invalidateSize());
  }
}

function bindEvents(els) {
  els.viewTargetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.viewTarget;
      if (target) switchView(target, els);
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

  if (els.modalCloseBtn && els.facilityModal) {
    els.modalCloseBtn.addEventListener('click', () => {
      els.facilityModal.hidden = true;
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && els.facilityModal && !els.facilityModal.hidden) {
      els.facilityModal.hidden = true;
      return;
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
}

function bootstrap() {
  const els = getElements();
  initCampusMap(els);
  bindEvents(els);
  renderChips(els);
  renderFacilities(els);
  loadCategoriesFromApi(els);
  loadFacilitiesFromApi(els);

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
    refreshCategories: () => loadCategoriesFromApi(els),
    refreshFacilities: () => loadFacilitiesFromApi(els),
    selectFacility: (id) => selectFacility(id, els),
    centerOnFcsit: () => state.mapController?.centerOnFcsit(),
    locateUser: () => state.mapController?.locateUser(),
    getViewport: () => state.mapController?.getViewport() ?? null,
    getState: () => ({
      ...state,
      markersById: undefined,
      mapController: undefined,
    }),
    switchView: (viewName) => switchView(viewName, els),
  };
}

document.addEventListener('DOMContentLoaded', bootstrap);
