/**
 * DMTA Generator – Interactive UI Controller, Plotly Renderer & CSV/PNG Exporter
 */
(function () {
  'use strict';

  // Colorblind-friendly scientific palettes (Light & Dark Mode) for up to 6 frequencies
  const FREQ_COLORS_LIGHT = [
    '#1d4ed8', // Deep Blue
    '#0d9488', // Teal
    '#16a34a', // Emerald
    '#d97706', // Amber
    '#ea580c', // Orange
    '#9333ea'  // Purple
  ];

  const FREQ_COLORS_DARK = [
    '#60a5fa', // Bright Sky Blue
    '#2dd4bf', // Bright Teal
    '#4ade80', // Bright Emerald
    '#fbbf24', // Bright Amber
    '#fb923c', // Bright Orange
    '#c084fc'  // Bright Purple
  ];

  const COMPARE_COLORS_LIGHT = [
    '#d97706', // Amber
    '#9333ea', // Purple
    '#dc2626', // Crimson
    '#2563eb', // Royal Blue
    '#16a34a', // Green
    '#db2777'  // Magenta
  ];

  const COMPARE_COLORS_DARK = [
    '#fbbf24', // Bright Amber
    '#c084fc', // Bright Purple
    '#f87171', // Bright Red
    '#60a5fa', // Bright Blue
    '#4ade80', // Bright Green
    '#f472b6'  // Bright Pink
  ];

  const THEME_STORAGE_KEY = 'dmta-theme';

  function isDarkTheme() {
    return document.documentElement.dataset.theme === 'dark';
  }

  function getFreqColors() {
    return isDarkTheme() ? FREQ_COLORS_DARK : FREQ_COLORS_LIGHT;
  }

  function getCompareColors() {
    return isDarkTheme() ? COMPARE_COLORS_DARK : COMPARE_COLORS_LIGHT;
  }

  function getPlotTheme() {
    if (isDarkTheme()) {
      return {
        fontColor: '#e2e8f0',
        paperBg: '#1e293b',
        plotBg: '#1e293b',
        gridColor: '#334155',
        zeroLineColor: '#475569',
        masterEPrime: '#60a5fa',
        masterEDouble: '#2dd4bf',
        masterTan: '#fbbf24',
        pronyPrimary: '#f8fafc',
        pronySecondary: '#94a3b8',
        pronyTan: '#fcd34d',
        relaxLine: '#2dd4bf',
        relaxFill: 'rgba(45, 212, 191, 0.12)',
        pronyDot: '#60a5fa',
        markerBorder: '#1e293b',
        stressLine: '#60a5fa',
        stressFill: 'rgba(96, 165, 250, 0.12)',
        refTangentLine: '#94a3b8'
      };
    }
    return {
      fontColor: '#182230',
      paperBg: '#ffffff',
      plotBg: '#ffffff',
      gridColor: '#e6ebf2',
      zeroLineColor: '#cbd5e1',
      masterEPrime: '#1d4ed8',
      masterEDouble: '#0d9488',
      masterTan: '#d97706',
      pronyPrimary: '#0f172a',
      pronySecondary: '#475569',
      pronyTan: '#b45309',
      relaxLine: '#0f766e',
      relaxFill: 'rgba(15, 118, 110, 0.08)',
      pronyDot: '#1d4ed8',
      markerBorder: '#ffffff',
      stressLine: '#1d4ed8',
      stressFill: 'rgba(29, 78, 216, 0.08)',
      refTangentLine: '#64748b'
    };
  }

  // Typical chalk-filled 2K-PU presets
  const PRESETS = {
    standard: {
      tStart: -60,
      eStart: 3200,
      tEnd: 120,
      eEnd: 45,
      tgMax: 20,
      tgWidth: 35,
      ea: 220,
      tRef: 23,
      beta: 0.55,
      secondaryStrength: 1.0,
      nProny: 24,
      maxLog10Tau: 10,
      noisePct: 0,
      nPoints: 200
    },
    soft: {
      tStart: -80,
      eStart: 2400,
      tEnd: 100,
      eEnd: 22,
      tgMax: -10,
      tgWidth: 42,
      ea: 185,
      tRef: 23,
      beta: 0.52,
      secondaryStrength: 1.0,
      nProny: 24,
      maxLog10Tau: 10,
      noisePct: 0,
      nPoints: 200
    },
    stiff: {
      tStart: -40,
      eStart: 4600,
      tEnd: 160,
      eEnd: 140,
      tgMax: 55,
      tgWidth: 48,
      ea: 260,
      tRef: 23,
      beta: 0.60,
      secondaryStrength: 1.0,
      nProny: 24,
      maxLog10Tau: 10,
      noisePct: 0,
      nPoints: 200
    }
  };

  const DEFAULT_FREQ_SLOTS = [
    { enabled: true, value: 1 },
    { enabled: false, value: 2 },
    { enabled: false, value: 5 },
    { enabled: true, value: 10 },
    { enabled: false, value: 20 },
    { enabled: true, value: 50 }
  ];

  const STRAIN_RATE_UNITS = {
    per_s: { label: '1/s', toPerSec: 1 },
    pct_per_s: { label: '%/s', toPerSec: 0.01 },
    pct_per_min: { label: '%/min', toPerSec: 0.01 / 60 }
  };

  const state = {
    ...PRESETS.standard,
    activeTab: 'fig1',
    fig2View: 'master',
    noiseSeed: 42,
    logY: true,
    showPronyFit: true,
    showShiftedSweeps: false,
    eaCompareEnabled: false,
    eaCompareText: '120, 350',
    pinnedTimeCurves: [],
    strainRatePerSec: 0.01,
    strainRateUnit: 'per_s',
    pinnedStressStrainCurves: [],
    visibleCurves: {
      ePrime: true,
      eDoublePrime: true,
      tanDelta: true
    },
    freqSlots: DEFAULT_FREQ_SLOTS.map((s) => ({ ...s }))
  };

  const TAB_PLOT_MAP = {
    fig1: 'plot-temp',
    fig2: 'plot-master-freq',
    fig3: 'plot-master-time',
    fig4: 'plot-stress-strain'
  };

  let latestResult = null;
  let rafId = null;
  let toastTimer = null;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const PLOT_CONFIG = {
    responsive: true,
    displaylogo: false,
    modeBarButtonsToRemove: ['lasso2d', 'select2d', 'toggleSpikelines']
  };

  const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  // Synced number input + range slider bindings
  const LINKED_FIELDS = [
    { key: 'tStart', inp: 'inp-t-start', rng: 'rng-t-start' },
    { key: 'eStart', inp: 'inp-e-start', rng: 'rng-e-start' },
    { key: 'tEnd', inp: 'inp-t-end', rng: 'rng-t-end' },
    { key: 'eEnd', inp: 'inp-e-end', rng: 'rng-e-end' },
    { key: 'tgMax', inp: 'inp-tg-max', rng: 'rng-tg-max' },
    { key: 'tgWidth', inp: 'inp-tg-width', rng: 'rng-tg-width' },
    { key: 'ea', inp: 'inp-ea', rng: 'rng-ea' },
    { key: 'tRef', inp: 'inp-t-ref', rng: 'rng-t-ref' },
    { key: 'beta', inp: 'inp-beta', rng: 'rng-beta' },
    { key: 'secondaryStrength', inp: 'inp-sec-damping', rng: 'rng-sec-damping' },
    { key: 'nProny', inp: 'inp-n-prony', rng: 'rng-n-prony' },
    { key: 'maxLog10Tau', inp: 'inp-max-log-tau', rng: 'rng-max-log-tau' },
    { key: 'noisePct', inp: 'inp-noise', rng: 'rng-noise' }
  ];

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visible'), 2400);
  }

  function setBanner(type, message) {
    const el = $('validation-banner');
    if (!message) {
      el.className = 'banner banner-hidden';
      el.textContent = '';
      return;
    }
    el.className = `banner ${type === 'error' ? 'banner-error' : 'banner-warn'}`;
    el.textContent = message;
  }

  function formatSci(val, digits) {
    if (!isFinite(val)) return '–';
    if (val === 0) return '0';
    return val.toExponential(digits === undefined ? 3 : digits);
  }

  function formatNum(val, decimals) {
    if (!isFinite(val)) return '–';
    return val.toFixed(decimals === undefined ? 2 : decimals);
  }

  /**
   * Build the 6 interactive frequency slots (checkbox + color swatch + editable Hz value).
   */
  function buildFreqSlots() {
    const container = $('freq-grid');
    container.innerHTML = '';

    state.freqSlots.forEach((slot, idx) => {
      const wrapper = document.createElement('div');
      wrapper.className = `freq-slot${slot.enabled ? ' active' : ''}`;

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.id = `freq-chk-${idx}`;
      chk.checked = slot.enabled;
      chk.title = `Frequenz ${idx + 1} ein-/ausblenden`;

      const dot = document.createElement('span');
      dot.className = 'freq-dot';
      dot.style.backgroundColor = getFreqColors()[idx];

      const num = document.createElement('input');
      num.type = 'number';
      num.id = `freq-val-${idx}`;
      num.min = '1';
      num.max = '50';
      num.step = '0.5';
      num.value = String(slot.value);
      num.title = 'Frequenz zwischen 1 Hz und 50 Hz';

      const unit = document.createElement('span');
      unit.className = 'freq-unit';
      unit.textContent = 'Hz';

      chk.addEventListener('change', () => {
        // Ensure at least one frequency stays checked
        const otherEnabled = state.freqSlots.some((s, i) => i !== idx && s.enabled);
        if (!chk.checked && !otherEnabled) {
          chk.checked = true;
          showToast('Mindestens eine Frequenz muss ausgewählt bleiben.');
          return;
        }
        state.freqSlots[idx].enabled = chk.checked;
        wrapper.classList.toggle('active', chk.checked);
        scheduleUpdate();
      });

      num.addEventListener('input', () => {
        const v = parseFloat(num.value);
        if (isFinite(v) && v >= 1 && v <= 50) {
          state.freqSlots[idx].value = v;
          scheduleUpdate();
        }
      });

      num.addEventListener('blur', () => {
        let v = parseFloat(num.value);
        if (!isFinite(v)) v = DEFAULT_FREQ_SLOTS[idx].value;
        v = Math.max(1, Math.min(50, v));
        num.value = String(v);
        state.freqSlots[idx].value = v;
        scheduleUpdate();
      });

      wrapper.append(chk, dot, num, unit);
      container.appendChild(wrapper);
    });
  }

  /**
   * Sync UI controls from state object (used on preset load & reset).
   */
  function syncInputsFromState() {
    LINKED_FIELDS.forEach(({ key, inp, rng }) => {
      const val = state[key];
      $(inp).value = String(val);
      const rngEl = $(rng);
      if (rngEl) {
        const min = parseFloat(rngEl.min);
        const max = parseFloat(rngEl.max);
        rngEl.value = String(Math.max(min, Math.min(max, val)));
      }
    });
    $('inp-n-points').value = String(state.nPoints);
    $('chk-log-y').checked = state.logY;
    $('chk-show-prony-fit').checked = state.showPronyFit;
    $('chk-show-shifted-sweeps').checked = state.showShiftedSweeps;
    $('chk-ea-compare').checked = state.eaCompareEnabled;
    $('inp-ea-compare').value = state.eaCompareText;
    syncStrainRateControls();
    updatePinButtonUI();
    updatePinFig4ButtonUI();
    buildFreqSlots();
  }

  function formatStrainRateNumber(val) {
    if (!isFinite(val) || val <= 0) return '0.01';
    if (val >= 0.001 && val < 100000) {
      return String(Number(val.toPrecision(4)));
    }
    return val.toExponential(2);
  }

  function formatStrainRateWithUnit(ratePerSec, unitKey) {
    const unit = STRAIN_RATE_UNITS[unitKey] || STRAIN_RATE_UNITS.per_s;
    const displayVal = ratePerSec / unit.toPerSec;
    return `${formatStrainRateNumber(displayVal)} ${unit.label}`;
  }

  function formatDuration(sec) {
    if (!isFinite(sec) || sec <= 0) return '–';
    if (sec < 1e-3) return `${(sec * 1e6).toFixed(1)} µs`;
    if (sec < 1) return `${(sec * 1e3).toFixed(2)} ms`;
    if (sec < 120) return `${sec.toFixed(2)} s`;
    if (sec < 7200) return `${(sec / 60).toFixed(2)} min`;
    if (sec < 172800) return `${(sec / 3600).toFixed(2)} h`;
    return `${sec.toExponential(2)} s`;
  }

  function syncStrainRateControls() {
    const unit = STRAIN_RATE_UNITS[state.strainRateUnit] || STRAIN_RATE_UNITS.per_s;
    const inp = $('inp-strain-rate');
    const sel = $('sel-strain-rate-unit');
    const rng = $('rng-log-strain-rate');
    if (sel) sel.value = state.strainRateUnit;
    if (inp) inp.value = formatStrainRateNumber(state.strainRatePerSec / unit.toPerSec);
    if (rng) {
      const logVal = Math.log10(Math.max(1e-6, Math.min(1e2, state.strainRatePerSec)));
      rng.value = String(Math.max(-6, Math.min(2, logVal)));
    }
  }

  function updatePinButtonUI() {
    const btnClear = $('btn-clear-pins');
    const count = state.pinnedTimeCurves.length;
    if (count > 0) {
      btnClear.classList.remove('btn-hidden');
      btnClear.textContent = `Leeren (${count})`;
    } else {
      btnClear.classList.add('btn-hidden');
    }
  }

  function updatePinFig4ButtonUI() {
    const btnClear = $('btn-clear-pins-fig4');
    if (!btnClear) return;
    const count = state.pinnedStressStrainCurves.length;
    if (count > 0) {
      btnClear.classList.remove('btn-hidden');
      btnClear.textContent = `Leeren (${count})`;
    } else {
      btnClear.classList.add('btn-hidden');
    }
  }

  function parseCompareEas() {
    if (!state.eaCompareEnabled) return [];
    const parts = String(state.eaCompareText || '').split(/[,;\s]+/);
    const vals = [];
    const seen = new Set();
    for (const raw of parts) {
      const v = parseFloat(raw.replace(',', '.'));
      if (isFinite(v) && v >= 20 && v <= 1000 && Math.abs(v - state.ea) > 0.5) {
        const key = v.toFixed(1);
        if (!seen.has(key)) {
          seen.add(key);
          vals.push(v);
        }
      }
      if (vals.length >= 5) break;
    }
    return vals;
  }

  /**
   * Apply Light or Dark theme, update button state, and refresh all charts.
   */
  function applyTheme(dark, persist) {
    if (dark) {
      document.documentElement.dataset.theme = 'dark';
    } else {
      delete document.documentElement.dataset.theme;
    }

    const btn = $('btn-theme-toggle');
    const icon = $('theme-icon');
    const label = $('theme-label');
    if (btn) btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    if (icon) icon.innerHTML = dark ? '&#9728;' : '&#9790;';
    if (label) label.textContent = dark ? 'Hell' : 'Dunkel';

    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
      } catch (_) {}
    }

    // Refresh frequency dots and charts with theme-optimized colors
    const freqColors = getFreqColors();
    document.querySelectorAll('#freq-grid .freq-dot').forEach((dot, idx) => {
      dot.style.backgroundColor = freqColors[idx % freqColors.length];
    });

    if (latestResult) {
      const freqEntries = getActiveFreqEntries();
      latestResult.freqEntries = freqEntries;
      renderFig1(latestResult.result, freqEntries);
      renderFig2(latestResult.result, freqEntries);
      renderArrheniusPlot(latestResult.result, freqEntries);
      renderFig3(latestResult.result);
      if (typeof renderFig4 === 'function') {
        renderFig4(latestResult.result);
      }
    }
  }

  /**
   * Enable the classic 5 laboratory DMTA frequencies (1, 2, 5, 10, 50 Hz).
   */
  function enableLab5Frequencies() {
    const lab5Enabled = [true, true, true, true, false, true];
    state.freqSlots.forEach((s, idx) => {
      s.enabled = lab5Enabled[idx];
    });
    buildFreqSlots();
    scheduleUpdate();
    showToast('5 Labor-Frequenzen aktiviert (1, 2, 5, 10, 50 Hz).');
  }

  /**
   * Switch Figure 2 sub-view between Frequency Master Curve and Arrhenius Plot (Ea regression).
   */
  function setFig2View(viewKey) {
    state.fig2View = viewKey === 'arrhenius' ? 'arrhenius' : 'master';
    const isArr = state.fig2View === 'arrhenius';

    document.querySelectorAll('.subview-btn[data-fig2-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-fig2-view') === state.fig2View);
    });

    const masterEl = $('plot-master-freq');
    const arrEl = $('fig2-arrhenius-view');
    if (masterEl) masterEl.hidden = isArr;
    if (arrEl) arrEl.hidden = !isArr;

    const titleEl = $('title-fig2');
    const linkEl = $('link-doc-fig2');
    if (titleEl) {
      titleEl.textContent = isArr
        ? 'Abbildung 2: Arrhenius-Plot (Ea-Rückrechnung aus tan δ-Maxima)'
        : 'Abbildung 2: Masterkurve (Frequenzdomäne)';
    }
    if (linkEl) {
      linkEl.href = isArr ? 'docs.html#ch4-arrhenius-plot' : 'docs.html#ch4-arrhenius';
      linkEl.innerHTML = isArr ? 'Theorie: Arrhenius-Fit &#8599;' : 'Theorie: TTS &#8599;';
      linkEl.title = isArr
        ? 'Kapitel 4.4: 5 Frequenzen & Arrhenius-Regression im neuen Tab öffnen'
        : 'Kapitel 4: TTS & Arrhenius-Masterkurve im neuen Tab öffnen';
    }

    if (latestResult) {
      updateFig2Subtitle(latestResult.result);
    }

    const activePlotId = isArr ? 'plot-arrhenius' : 'plot-master-freq';
    if (typeof Plotly !== 'undefined') {
      const plotEl = $(activePlotId);
      if (plotEl) {
        requestAnimationFrame(() => {
          if (plotEl.data) {
            Plotly.Plots.resize(plotEl);
          }
        });
      }
    }
  }

  /**
   * Switch active workspace tab and resize Plotly chart if applicable.
   */
  function activateTab(tabKey) {
    state.activeTab = tabKey;
    document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
      const isActive = btn.getAttribute('data-tab') === tabKey;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const isActive = panel.id === `panel-${tabKey}`;
      panel.classList.toggle('active', isActive);
      panel.hidden = !isActive;
    });

    let plotId = TAB_PLOT_MAP[tabKey];
    if (tabKey === 'fig2' && state.fig2View === 'arrhenius') {
      plotId = 'plot-arrhenius';
    }
    if (plotId && typeof Plotly !== 'undefined') {
      const plotEl = $(plotId);
      if (plotEl) {
        requestAnimationFrame(() => {
          if (plotEl.data) {
            Plotly.Plots.resize(plotEl);
          }
        });
      }
    }
  }

  /**
   * Wire all event listeners for real-time updates.
   */
  function bindEvents() {
    // Theme toggle button & cross-tab localStorage sync
    const themeBtn = $('btn-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const nextDark = !isDarkTheme();
        applyTheme(nextDark, true);
        showToast(nextDark ? 'Dark Mode aktiviert.' : 'Heller Modus aktiviert.');
      });
    }

    window.addEventListener('storage', (e) => {
      if (e.key === THEME_STORAGE_KEY) {
        applyTheme(e.newValue === 'dark', false);
      }
    });

    // Workspace Tabs
    const tabButtons = Array.from(document.querySelectorAll('.tab-btn[data-tab]'));
    tabButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        activateTab(btn.getAttribute('data-tab'));
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const dir = e.key === 'ArrowRight' ? 1 : -1;
          const next = tabButtons[(idx + dir + tabButtons.length) % tabButtons.length];
          next.focus();
          activateTab(next.getAttribute('data-tab'));
        }
      });
    });
    LINKED_FIELDS.forEach(({ key, inp, rng }) => {
      const inpEl = $(inp);
      const rngEl = $(rng);

      inpEl.addEventListener('input', () => {
        const v = parseFloat(inpEl.value);
        if (isFinite(v)) {
          state[key] = v;
          if (rngEl) {
            const min = parseFloat(rngEl.min);
            const max = parseFloat(rngEl.max);
            rngEl.value = String(Math.max(min, Math.min(max, v)));
          }
          scheduleUpdate();
        }
      });

      if (rngEl) {
        rngEl.addEventListener('input', () => {
          const v = parseFloat(rngEl.value);
          state[key] = v;
          inpEl.value = String(v);
          scheduleUpdate();
        });
      }
    });

    $('inp-n-points').addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (isFinite(v) && v >= 60 && v <= 500) {
        state.nPoints = v;
        scheduleUpdate();
      }
    });

    $('chk-log-y').addEventListener('change', (e) => {
      state.logY = e.target.checked;
      scheduleUpdate();
    });

    $('chk-show-prony-fit').addEventListener('change', (e) => {
      state.showPronyFit = e.target.checked;
      scheduleUpdate();
    });

    $('chk-show-shifted-sweeps').addEventListener('change', (e) => {
      state.showShiftedSweeps = e.target.checked;
      scheduleUpdate();
    });

    $('chk-ea-compare').addEventListener('change', (e) => {
      state.eaCompareEnabled = e.target.checked;
      scheduleUpdate();
    });

    $('inp-ea-compare').addEventListener('input', (e) => {
      state.eaCompareText = e.target.value;
      if (!state.eaCompareEnabled) {
        state.eaCompareEnabled = true;
        $('chk-ea-compare').checked = true;
      }
      scheduleUpdate();
    });

    $('btn-pin-fig3').addEventListener('click', () => {
      if (!latestResult) return;
      if (state.pinnedTimeCurves.length >= 5) {
        showToast('Maximal 5 gemerkte Kurven gleichzeitig möglich.');
        return;
      }
      const mt = latestResult.result.masterTime;
      const label = `Eₐ=${formatNum(state.ea, 0)}, Tref=${formatNum(state.tRef, 0)}°C, Tg=${formatNum(state.tgMax, 0)}°C`;
      state.pinnedTimeCurves.push({
        label,
        timeRed: mt.timeRed.slice(),
        eRelax: mt.eRelax.slice()
      });
      updatePinButtonUI();
      scheduleUpdate();
      showToast(`Kurve gemerkt: ${label}`);
    });

    $('btn-clear-pins').addEventListener('click', () => {
      state.pinnedTimeCurves = [];
      updatePinButtonUI();
      scheduleUpdate();
      showToast('Gemerkte Vergleichskurven gelöscht.');
    });

    // Figure 4: Strain rate controls & curve pinning
    const inpStrainRate = $('inp-strain-rate');
    const selStrainRateUnit = $('sel-strain-rate-unit');
    const rngLogStrainRate = $('rng-log-strain-rate');

    if (inpStrainRate) {
      inpStrainRate.addEventListener('input', () => {
        const v = parseFloat(inpStrainRate.value);
        if (isFinite(v) && v > 0) {
          const unit = STRAIN_RATE_UNITS[state.strainRateUnit] || STRAIN_RATE_UNITS.per_s;
          state.strainRatePerSec = Math.max(1e-9, Math.min(1e6, v * unit.toPerSec));
          if (rngLogStrainRate) {
            const logVal = Math.log10(Math.max(1e-6, Math.min(1e2, state.strainRatePerSec)));
            rngLogStrainRate.value = String(Math.max(-6, Math.min(2, logVal)));
          }
          if (latestResult) renderFig4(latestResult.result);
        }
      });

      inpStrainRate.addEventListener('blur', () => {
        const v = parseFloat(inpStrainRate.value);
        if (!isFinite(v) || v <= 0) {
          syncStrainRateControls();
        }
      });
    }

    if (selStrainRateUnit) {
      selStrainRateUnit.addEventListener('change', (e) => {
        if (!STRAIN_RATE_UNITS[e.target.value]) return;
        state.strainRateUnit = e.target.value;
        syncStrainRateControls();
        if (latestResult) renderFig4(latestResult.result);
      });
    }

    if (rngLogStrainRate) {
      rngLogStrainRate.addEventListener('input', () => {
        const logV = parseFloat(rngLogStrainRate.value);
        if (isFinite(logV)) {
          state.strainRatePerSec = Math.pow(10, logV);
          const unit = STRAIN_RATE_UNITS[state.strainRateUnit] || STRAIN_RATE_UNITS.per_s;
          if (inpStrainRate) {
            inpStrainRate.value = formatStrainRateNumber(state.strainRatePerSec / unit.toPerSec);
          }
          if (latestResult) renderFig4(latestResult.result);
        }
      });
    }

    const btnPinFig4 = $('btn-pin-fig4');
    if (btnPinFig4) {
      btnPinFig4.addEventListener('click', () => {
        if (!latestResult || !latestResult.stressStrain) return;
        if (state.pinnedStressStrainCurves.length >= 6) {
          showToast('Maximal 6 gemerkte Kurven gleichzeitig möglich.');
          return;
        }
        const ss = latestResult.stressStrain;
        const rateStr = formatStrainRateWithUnit(state.strainRatePerSec, state.strainRateUnit);
        const label = `ε̇=${rateStr}, Tref=${formatNum(state.tRef, 0)}°C, Tg=${formatNum(state.tgMax, 0)}°C`;
        state.pinnedStressStrainCurves.push({
          label,
          rateStr,
          strainRatePerSec: state.strainRatePerSec,
          strainPct: ss.strainPct.slice(),
          stressMPa: ss.stressMPa.slice(),
          tangentModulusMPa: ss.tangentModulusMPa.slice()
        });
        updatePinFig4ButtonUI();
        renderFig4(latestResult.result);
        showToast(`Kurve gemerkt: ${label}`);
      });
    }

    const btnClearPinsFig4 = $('btn-clear-pins-fig4');
    if (btnClearPinsFig4) {
      btnClearPinsFig4.addEventListener('click', () => {
        state.pinnedStressStrainCurves = [];
        updatePinFig4ButtonUI();
        if (latestResult) renderFig4(latestResult.result);
        showToast('Gemerkte Spannungs-Dehnungs-Kurven gelöscht.');
      });
    }

    $('btn-reseed').addEventListener('click', () => {
      state.noiseSeed = Math.floor(Math.random() * 100000) + 1;
      if (state.noisePct === 0) {
        state.noisePct = 1.0;
        $('inp-noise').value = '1';
        $('rng-noise').value = '1';
      }
      scheduleUpdate();
    });

    $('btn-freq-all').addEventListener('click', () => {
      state.freqSlots.forEach((s) => { s.enabled = true; });
      buildFreqSlots();
      scheduleUpdate();
    });

    const btnFreqLab5 = $('btn-freq-lab5');
    if (btnFreqLab5) {
      btnFreqLab5.addEventListener('click', enableLab5Frequencies);
    }

    const btnArrLab5 = $('btn-arrhenius-enable-lab5');
    if (btnArrLab5) {
      btnArrLab5.addEventListener('click', enableLab5Frequencies);
    }

    $('btn-freq-one').addEventListener('click', () => {
      state.freqSlots.forEach((s, i) => { s.enabled = i === 0; });
      buildFreqSlots();
      scheduleUpdate();
    });

    // Sub-view toggle in Figure 2 (Masterkurve vs. Arrhenius-Plot)
    document.querySelectorAll('.subview-btn[data-fig2-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setFig2View(btn.getAttribute('data-fig2-view'));
      });
    });

    // Curve type pill toggles for Figure 1
    document.querySelectorAll('.pill-toggle[data-curve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-curve');
        const nextVal = !state.visibleCurves[key];
        const anyOther = Object.keys(state.visibleCurves).some(
          (k) => k !== key && state.visibleCurves[k]
        );
        if (!nextVal && !anyOther) {
          showToast('Mindestens eine Kurvengröße muss aktiv bleiben.');
          return;
        }
        state.visibleCurves[key] = nextVal;
        btn.classList.toggle('active', nextVal);
        scheduleUpdate();
      });
    });

    // Presets
    $('preset-select').addEventListener('change', (e) => {
      const preset = PRESETS[e.target.value];
      if (!preset) return;
      Object.assign(state, preset);
      syncInputsFromState();
      scheduleUpdate();
      showToast(`Preset „${e.target.options[e.target.selectedIndex].text}“ geladen.`);
    });

    $('btn-reset').addEventListener('click', () => {
      Object.assign(state, PRESETS.standard);
      state.freqSlots = DEFAULT_FREQ_SLOTS.map((s) => ({ ...s }));
      state.fig2View = 'master';
      state.logY = true;
      state.showPronyFit = true;
      state.showShiftedSweeps = false;
      state.eaCompareEnabled = false;
      state.eaCompareText = '120, 350';
      state.pinnedTimeCurves = [];
      state.strainRatePerSec = 0.01;
      state.strainRateUnit = 'per_s';
      state.pinnedStressStrainCurves = [];
      state.visibleCurves = { ePrime: true, eDoublePrime: true, tanDelta: true };
      document.querySelectorAll('.pill-toggle[data-curve]').forEach((b) => b.classList.add('active'));
      setFig2View('master');
      $('preset-select').value = 'standard';
      syncInputsFromState();
      scheduleUpdate();
      showToast('Standardwerte wiederhergestellt.');
    });

    // Export Buttons
    $('btn-csv-fig1').addEventListener('click', exportFig1CSV);
    $('btn-csv-fig2').addEventListener('click', () => {
      if (state.fig2View === 'arrhenius') exportArrheniusCSV();
      else exportFig2CSV();
    });
    $('btn-csv-fig3').addEventListener('click', exportFig3CSV);
    $('btn-csv-fig4').addEventListener('click', exportFig4CSV);
    $('btn-csv-prony').addEventListener('click', exportPronyCSV);

    $('btn-png-fig1').addEventListener('click', () => downloadPNG('plot-temp', 'DMTA_Abb1_Temperatur'));
    $('btn-png-fig2').addEventListener('click', () => {
      if (state.fig2View === 'arrhenius') {
        downloadPNG('plot-arrhenius', 'DMTA_Abb2_Arrhenius_Plot');
      } else {
        downloadPNG('plot-master-freq', 'DMTA_Abb2_Masterkurve_Frequenz');
      }
    });
    $('btn-png-fig3').addEventListener('click', () => downloadPNG('plot-master-time', 'DMTA_Abb3_Masterkurve_Zeit'));
    $('btn-png-fig4').addEventListener('click', () => downloadPNG('plot-stress-strain', 'DMTA_Abb4_Spannung_Dehnung'));

    $('btn-copy-tsv').addEventListener('click', copyPronyTSV);
    $('btn-copy-abaqus').addEventListener('click', copyPronyAbaqus);

    // Update Erweitert button label & scroll smoothly into view when expanded
    const advDetails = $('advanced-details');
    if (advDetails) {
      advDetails.addEventListener('toggle', () => {
        const lbl = $('adv-toggle-label');
        if (lbl) lbl.textContent = advDetails.open ? 'Zuklappen' : 'Aufklappen';
        if (advDetails.open) {
          advDetails.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }
  }

  /**
   * Validate user inputs before running solver.
   */
  function validateState() {
    if (state.tStart <= -270 || state.tEnd <= -270 || state.tRef <= -270 || state.tgMax <= -270) {
      return 'Temperaturen müssen größer als -270 °C (absoluter Nullpunkt) sein.';
    }
    if (state.tStart >= state.tEnd - 5) {
      return 'T_Anfang (kalt) muss mindestens 5 °C kleiner als T_Ende (warm) sein.';
    }
    if (state.eStart <= 0 || state.eEnd <= 0) {
      return "E'_Anfang und E'_Ende müssen größer als 0 MPa sein.";
    }
    if (state.eStart <= state.eEnd * 1.1) {
      return "E'_Anfang (glasartig) muss größer als E'_Ende (gummielastisch) sein.";
    }
    if (state.tgWidth < 2) {
      return 'T_g,Breite (FWHM) muss mindestens 2 °C betragen.';
    }
    if (state.ea < 10 || state.ea > 1200) {
      return 'Aktivierungsenergie E_a muss zwischen 10 und 1200 kJ/mol liegen.';
    }
    if (state.beta < 0.2 || state.beta > 1.0) {
      return 'Asymmetrie β muss zwischen 0,20 und 1,00 liegen.';
    }
    return null;
  }

  /**
   * Gather active frequencies (preserving original color slot mapping).
   */
  function getActiveFreqEntries() {
    const entries = [];
    const seen = new Set();
    const freqColors = getFreqColors();
    state.freqSlots.forEach((slot, idx) => {
      if (!slot.enabled) return;
      const clamped = Math.max(1, Math.min(50, slot.value));
      const key = clamped.toFixed(3);
      if (seen.has(key)) return;
      seen.add(key);
      entries.push({ freq: clamped, color: freqColors[idx % freqColors.length] });
    });
    entries.sort((a, b) => a.freq - b.freq);
    return entries;
  }

  function scheduleUpdate() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      runSimulationAndRender();
    });
  }

  function runSimulationAndRender() {
    const err = validateState();
    if (err) {
      setBanner('error', err);
      return;
    }

    const freqEntries = getActiveFreqEntries();
    const frequencies = freqEntries.map((e) => e.freq);

    const result = window.DMTAMath.generateDMTA({
      tStart: state.tStart,
      eStart: state.eStart,
      tEnd: state.tEnd,
      eEnd: state.eEnd,
      tgMax: state.tgMax,
      tgWidth: state.tgWidth,
      ea: state.ea,
      tRef: state.tRef,
      beta: state.beta,
      secondaryStrength: state.secondaryStrength,
      nProny: state.nProny,
      maxLog10Tau: state.maxLog10Tau,
      nPoints: state.nPoints,
      noisePct: state.noisePct,
      noiseSeed: state.noiseSeed,
      frequencies
    });

    latestResult = { result, freqEntries };

    if (result.model.warning) {
      setBanner('warn', result.model.warning);
    } else {
      setBanner(null, null);
    }

    updateKPIs(result);
    renderFig1(result, freqEntries);
    renderFig2(result, freqEntries);
    renderArrheniusPlot(result, freqEntries);
    renderFig3(result);
    renderPronyTable(result);
    renderFig4(result);
  }

  function updateFig2Subtitle(result) {
    const tRefStr = `${formatNum(state.tRef, 1)} °C`;
    if (state.fig2View === 'arrhenius') {
      const arr = result.arrheniusFit;
      if (arr && arr.valid) {
        const sign = arr.relErrorPct >= 0 ? '+' : '';
        $('sub-fig2').innerHTML =
          `Lineare Regression ln(f) über 1000/T<sub>g,K</sub> aus ${arr.points.length} Frequenzen ` +
          `&nbsp;|&nbsp; E<sub>a,fit</sub> = <strong>${formatNum(arr.eaFitKjMol, 1)} kJ/mol</strong> ` +
          `(${sign}${formatNum(arr.relErrorPct, 2)} % zu Soll ${formatNum(arr.targetEaKjMol, 0)} kJ/mol, R² = ${formatNum(arr.r2, 5)})`;
      } else {
        $('sub-fig2').innerHTML =
          'Lineare Regression ln(f) über 1000/T<sub>g,K</sub> aus den tan &delta;-Maxima (mind. 2 Frequenzen erforderlich)';
      }
      return;
    }
    $('sub-fig2').innerHTML = `E', E'' &amp; tan &delta; über geshifteter Frequenz f·a<sub>T</sub> bei T<sub>ref</sub> = ${tRefStr}`;
  }

  function updateKPIs(result) {
    const { model, prony } = result;
    $('kpi-tan-peak').textContent = formatNum(model.tanPeak, 3);
    $('kpi-tg-fwhm').textContent = `${formatNum(state.tgMax, 1)} °C / ${formatNum(model.achievedFwhm, 1)} °C`;
    $('kpi-moduli').textContent = `${formatNum(prony.eInst, 0)} / ${formatNum(prony.eEq, 1)} MPa`;
    $('kpi-hn').textContent = `α=${formatNum(model.alpha, 3)} / β=${formatNum(model.beta, 2)}`;
    $('kpi-fit').textContent = `${formatNum(prony.fitMetrics.rmsRelErrPct, 2)} % / R²=${formatNum(prony.fitMetrics.r2Log, 5)}`;

    const tRefStr = `${formatNum(state.tRef, 1)} °C`;
    // Compute transition midpoint time t_mid where E(t) crosses geometric midpoint sqrt(E_start * E_end)
    const midTarget = Math.sqrt(state.eStart * state.eEnd);
    let tMidStr = '–';
    const mt = result.masterTime;
    for (let i = 1; i < mt.eRelax.length; i++) {
      if (mt.eRelax[i - 1] >= midTarget && mt.eRelax[i] <= midTarget) {
        const frac = (mt.eRelax[i - 1] - midTarget) / Math.max(mt.eRelax[i - 1] - mt.eRelax[i], 1e-9);
        const logT = mt.log10TimeRed[i - 1] + frac * (mt.log10TimeRed[i] - mt.log10TimeRed[i - 1]);
        tMidStr = `${Math.pow(10, logT).toExponential(1)} s`;
        break;
      }
    }
    updateFig2Subtitle(result);
    $('sub-fig3').innerHTML = `Relaxationsmodul E(t) bei T<sub>ref</sub> = ${tRefStr} &nbsp;|&nbsp; Übergangszeit t<sub>1/2</sub> &approx; ${tMidStr}`;
  }

  /**
   * Figure 1: E', E'' (left axis) & tan delta (secondary right axis) vs Temperature
   */
  function renderFig1(result, freqEntries) {
    const theme = getPlotTheme();
    const freqColors = getFreqColors();
    const traces = [];
    const colorMap = new Map(freqEntries.map((e) => [e.freq, e.color]));

    result.tempSweeps.forEach((sweep) => {
      const color = colorMap.get(sweep.freq) || freqColors[0];
      const fLabel = `${sweep.freq} Hz`;

      if (state.visibleCurves.ePrime) {
        traces.push({
          x: sweep.temperatures,
          y: sweep.ePrime,
          name: `E' (${fLabel})`,
          type: 'scatter',
          mode: 'lines',
          line: { color, width: 2.4, dash: 'solid' },
          hovertemplate: `<b>E' (${fLabel})</b><br>T = %{x:.1f} °C<br>E' = %{y:.2f} MPa<extra></extra>`
        });
      }

      if (state.visibleCurves.eDoublePrime) {
        traces.push({
          x: sweep.temperatures,
          y: sweep.eDoublePrime,
          name: `E'' (${fLabel})`,
          type: 'scatter',
          mode: 'lines',
          line: { color, width: 1.8, dash: 'dash' },
          hovertemplate: `<b>E'' (${fLabel})</b><br>T = %{x:.1f} °C<br>E'' = %{y:.2f} MPa<extra></extra>`
        });
      }

      if (state.visibleCurves.tanDelta) {
        traces.push({
          x: sweep.temperatures,
          y: sweep.tanDelta,
          name: `tan δ (${fLabel})`,
          yaxis: 'y2',
          type: 'scatter',
          mode: 'lines',
          line: { color, width: 2.0, dash: 'dot' },
          hovertemplate: `<b>tan δ (${fLabel})</b><br>T = %{x:.1f} °C<br>tan δ = %{y:.4f}<extra></extra>`
        });
      }
    });

    const logMin = Math.log10(Math.max(state.eEnd * 0.02, 0.05));
    const logMax = Math.log10(Math.max(state.eStart * 1.6, 10));

    const layout = {
      font: { family: FONT_FAMILY, size: 12, color: theme.fontColor },
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 74, r: 72, t: 18, b: 56 },
      hovermode: 'closest',
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.18,
        xanchor: 'left',
        x: 0,
        font: { size: 11, color: theme.fontColor }
      },
      xaxis: {
        title: { text: 'Temperatur T [°C]', standoff: 8 },
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        range: [state.tStart, state.tEnd]
      },
      yaxis: {
        title: { text: "Speicher- / Verlustmodul E', E'' [MPa]", standoff: 8 },
        type: state.logY ? 'log' : 'linear',
        range: state.logY ? [logMin, logMax] : undefined,
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        exponentformat: 'power',
        showexponent: 'all'
      },
      yaxis2: {
        title: { text: 'Verlustfaktor tan δ [-]', standoff: 8 },
        overlaying: 'y',
        side: 'right',
        rangemode: 'tozero',
        showgrid: false,
        zeroline: false
      }
    };

    Plotly.react('plot-temp', traces, layout, PLOT_CONFIG);
  }

  /**
   * Figure 2: Frequency-Domain Master Curve (E', E'' & tan delta vs shifted frequency f * a_T)
   */
  function renderFig2(result, freqEntries) {
    const theme = getPlotTheme();
    const freqColors = getFreqColors();
    const { masterFreq, tempSweeps } = result;
    const traces = [];

    // Continuous HN Master Curve
    traces.push({
      x: masterFreq.freqRed,
      y: masterFreq.ePrime,
      name: "E' (Masterkurve)",
      type: 'scatter',
      mode: 'lines',
      line: { color: theme.masterEPrime, width: state.showShiftedSweeps ? 2.0 : 2.6 },
      opacity: state.showShiftedSweeps ? 0.65 : 1.0,
      hovertemplate: "<b>E'</b><br>f·a<sub>T</sub> = %{x:.2e} Hz<br>E' = %{y:.2f} MPa<extra></extra>"
    });

    traces.push({
      x: masterFreq.freqRed,
      y: masterFreq.eDoublePrime,
      name: "E'' (Masterkurve)",
      type: 'scatter',
      mode: 'lines',
      line: { color: theme.masterEDouble, width: 2.1 },
      hovertemplate: "<b>E''</b><br>f·a<sub>T</sub> = %{x:.2e} Hz<br>E'' = %{y:.2f} MPa<extra></extra>"
    });

    traces.push({
      x: masterFreq.freqRed,
      y: masterFreq.tanDelta,
      name: 'tan δ (Masterkurve)',
      yaxis: 'y2',
      type: 'scatter',
      mode: 'lines',
      line: { color: theme.masterTan, width: 2.1 },
      hovertemplate: '<b>tan δ</b><br>f·a<sub>T</sub> = %{x:.2e} Hz<br>tan δ = %{y:.4f}<extra></extra>'
    });

    // Optional Prony series fit comparison
    if (state.showPronyFit) {
      traces.push({
        x: masterFreq.freqRed,
        y: masterFreq.pronyEPrime,
        name: "E' (Prony)",
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.pronyPrimary, width: 1.5, dash: 'dash' },
        hovertemplate: "<b>E' (Prony)</b><br>f·a<sub>T</sub> = %{x:.2e} Hz<br>E' = %{y:.2f} MPa<extra></extra>"
      });
      traces.push({
        x: masterFreq.freqRed,
        y: masterFreq.pronyEDoublePrime,
        name: "E'' (Prony)",
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.pronySecondary, width: 1.4, dash: 'dot' },
        hovertemplate: "<b>E'' (Prony)</b><br>f·a<sub>T</sub> = %{x:.2e} Hz<br>E'' = %{y:.2f} MPa<extra></extra>"
      });
      traces.push({
        x: masterFreq.freqRed,
        y: masterFreq.pronyTanDelta,
        name: 'tan δ (Prony)',
        yaxis: 'y2',
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.pronyTan, width: 1.4, dash: 'dashdot' },
        hovertemplate: '<b>tan δ (Prony)</b><br>f·a<sub>T</sub> = %{x:.2e} Hz<br>tan δ = %{y:.4f}<extra></extra>'
      });
    }

    // Optional overlay of individual shifted sweeps from Figure 1 (drawn ON TOP to clearly show TTS collapse!)
    if (state.showShiftedSweeps) {
      const colorMap = new Map(freqEntries.map((e) => [e.freq, e.color]));
      const symbols = ['circle-open', 'triangle-up-open', 'square-open', 'diamond-open', 'cross-open', 'x-open'];
      const hasNoise = state.noisePct > 0;

      tempSweeps.forEach((sweep, fIdx) => {
        const color = colorMap.get(sweep.freq) || freqColors[fIdx % freqColors.length];
        const symbol = symbols[fIdx % symbols.length];

        // Subsample cleanly when noise-free (~38 distinct markers per frequency with staggered offset)
        // so overlapping frequencies remain individually legible on top of the master curve.
        const step = hasNoise ? 1 : Math.max(1, Math.round(sweep.freqRed.length / 38));
        const offset = hasNoise ? 0 : (fIdx % step);
        const xPts = [];
        const yPts = [];
        const tPts = [];
        for (let i = offset; i < sweep.freqRed.length; i += step) {
          xPts.push(sweep.freqRed[i]);
          yPts.push(sweep.ePrime[i]);
          tPts.push(sweep.temperatures[i]);
        }

        traces.push({
          x: xPts,
          y: yPts,
          customdata: tPts,
          name: `E' Shift (${sweep.freq} Hz)`,
          type: 'scatter',
          mode: 'markers',
          marker: {
            color,
            symbol,
            size: hasNoise ? 5.5 : 7.5,
            opacity: hasNoise ? 0.78 : 0.92,
            line: { color, width: hasNoise ? 1.4 : 1.9 }
          },
          showlegend: true,
          hovertemplate: `<b>E' Shift (${sweep.freq} Hz)</b><br>T = %{customdata:.1f} °C<br>f·a<sub>T</sub> = %{x:.2e} Hz<br>E' = %{y:.2f} MPa<extra></extra>`
        });
      });
    }

    const logMin = Math.log10(Math.max(state.eEnd * 0.02, 0.05));
    const logMax = Math.log10(Math.max(state.eStart * 1.6, 10));

    const layout = {
      font: { family: FONT_FAMILY, size: 12, color: theme.fontColor },
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 72, r: 72, t: 16, b: 74 },
      hovermode: 'closest',
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.22,
        xanchor: 'left',
        x: 0,
        font: { size: 11, color: theme.fontColor }
      },
      xaxis: {
        title: { text: 'Reduzierte Frequenz f · a<sub>T</sub> [Hz]', standoff: 8 },
        type: 'log',
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        exponentformat: 'power',
        showexponent: 'all'
      },
      yaxis: {
        title: { text: "E', E'' [MPa]", standoff: 8 },
        type: state.logY ? 'log' : 'linear',
        range: state.logY ? [logMin, logMax] : undefined,
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        exponentformat: 'power',
        showexponent: 'all'
      },
      yaxis2: {
        title: { text: 'tan δ [-]', standoff: 8 },
        overlaying: 'y',
        side: 'right',
        rangemode: 'tozero',
        showgrid: false,
        zeroline: false
      }
    };

    Plotly.react('plot-master-freq', traces, layout, PLOT_CONFIG);
  }

  /**
   * Figure 2 Sub-View B: Arrhenius Plot (ln f vs. 1000 / T_g,K) & Ea back-calculation
   */
  function renderArrheniusPlot(result, freqEntries) {
    const plotEl = $('plot-arrhenius');
    const metaEl = $('arrhenius-meta-bar');
    const emptyEl = $('arrhenius-empty');
    const gridEl = $('arrhenius-grid');
    const tbody = $('arrhenius-tbody');
    if (!plotEl || !metaEl || !emptyEl || !gridEl || !tbody) return;

    const arr = result.arrheniusFit;
    const theme = getPlotTheme();
    const freqColors = getFreqColors();
    const colorMap = new Map(freqEntries.map((e) => [e.freq, e.color]));

    if (!arr || !arr.valid) {
      emptyEl.hidden = false;
      gridEl.hidden = true;
      metaEl.innerHTML =
        `<span>Aktive Frequenzen: <strong>${arr ? arr.points.length : 0}</strong></span>` +
        `<span>Soll E<sub>a</sub>: <strong>${formatNum(state.ea, 1)} kJ/mol</strong></span>` +
        `<span>Hinweis: Mindestens 2 Frequenzen für die lineare Arrhenius-Regression erforderlich.</span>`;
      tbody.innerHTML = '';
      return;
    }

    emptyEl.hidden = true;
    gridEl.hidden = false;

    const sign = arr.relErrorPct >= 0 ? '+' : '';
    const labBtnHtml =
      arr.points.length < 5
        ? `<button type="button" class="btn btn-xs arrhenius-bar-action" id="btn-arr-bar-lab5" title="Typische 5 Labor-Frequenzen aktivieren">5 Labor-Frequenzen</button>`
        : '';

    metaEl.innerHTML =
      `<span>E<sub>a</sub> (Soll): <strong>${formatNum(arr.targetEaKjMol, 1)} kJ/mol</strong></span>` +
      `<span>E<sub>a,fit</sub> (Lin. Regression): <strong>${formatNum(arr.eaFitKjMol, 2)} kJ/mol</strong></span>` +
      `<span>Abweichung: <strong>${sign}${formatNum(arr.relErrorPct, 2)} %</strong></span>` +
      `<span>R²: <strong>${formatNum(arr.r2, 5)}</strong></span>` +
      `<span>Steigung m: <strong>${formatNum(arr.slope, 2)} K</strong></span>` +
      (arr.anyClipped ? `<span style="color:var(--warn-text)">&#9888; Peak nahe T-Rand!</span>` : '') +
      labBtnHtml;

    const barLabBtn = $('btn-arr-bar-lab5');
    if (barLabBtn) {
      barLabBtn.addEventListener('click', enableLab5Frequencies);
    }

    const traces = [];

    // 1. Linear regression line
    traces.push({
      x: arr.fitLine.x,
      y: arr.fitLine.y,
      name: `Lineare Regression (Eₐ,fit = ${formatNum(arr.eaFitKjMol, 1)} kJ/mol)`,
      type: 'scatter',
      mode: 'lines',
      line: { color: theme.masterEPrime, width: 2.5 },
      hovertemplate: '<b>Lineare Regression</b><br>1000/T<sub>g,K</sub> = %{x:.4f} K<sup>-1</sup><br>ln(f) = %{y:.3f}<extra></extra>'
    });

    // 2. Theoretical target line (shown whenever measurement noise is active or discrepancy > 1%)
    if (state.noisePct > 0 || Math.abs(arr.relErrorPct) > 1.0) {
      traces.push({
        x: arr.theoryLine.x,
        y: arr.theoryLine.y,
        name: `Soll-Gerade (Eₐ = ${formatNum(arr.targetEaKjMol, 0)} kJ/mol)`,
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.masterTan, width: 1.8, dash: 'dash' },
        hovertemplate: '<b>Soll-Gerade</b><br>1000/T<sub>g,K</sub> = %{x:.4f} K<sup>-1</sup><br>ln(f) = %{y:.3f}<extra></extra>'
      });
    }

    // 3. Individual frequency peak markers colored identically to Figure 1
    const ptColors = arr.points.map((p, idx) => colorMap.get(p.freq) || freqColors[idx % freqColors.length]);
    traces.push({
      x: arr.points.map((p) => p.invT1000),
      y: arr.points.map((p) => p.lnFreq),
      text: arr.points.map((p) => `${p.freq} Hz`),
      customdata: arr.points.map((p) => [p.freq, p.tgPeakC, p.tanDeltaPeak]),
      name: 'Extrahierte tan δ-Maxima',
      type: 'scatter',
      mode: 'markers+text',
      textposition: 'top right',
      textfont: { size: 11, color: theme.fontColor },
      marker: {
        color: ptColors,
        size: 10,
        line: { color: theme.markerBorder, width: 1.5 }
      },
      hovertemplate:
        '<b>f = %{customdata[0]} Hz</b><br>' +
        'T<sub>g,peak</sub> = %{customdata[1]:.2f} °C<br>' +
        '1000/T<sub>g,K</sub> = %{x:.4f} K<sup>-1</sup><br>' +
        'ln(f) = %{y:.3f}<br>' +
        'tan δ<sub>max</sub> = %{customdata[2]:.4f}<extra></extra>'
    });

    // Anchor X-axis around 1000/Tg(1 Hz) with fixed visual span (~0.42 K^-1) so changing Ea
    // visibly tilts the regression line steeper/flatter instead of merely rescaling the X-axis.
    const xRef1Hz = 1000 / (state.tgMax + 273.15);
    const ptXs = arr.points.map((p) => p.invT1000);
    const ptYs = arr.points.map((p) => p.lnFreq);
    const xLeft = Math.min(xRef1Hz - 0.37, Math.min(...ptXs) - 0.03);
    const xRight = Math.max(xRef1Hz + 0.05, Math.max(...ptXs) + 0.03);
    const yBottom = Math.min(-0.4, Math.min(...ptYs) - 0.35);
    const yTop = Math.max(4.45, Math.max(...ptYs) + 0.45);

    const layout = {
      font: { family: FONT_FAMILY, size: 12, color: theme.fontColor },
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 64, r: 24, t: 18, b: 70 },
      hovermode: 'closest',
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.22,
        xanchor: 'left',
        x: 0,
        font: { size: 11, color: theme.fontColor }
      },
      xaxis: {
        title: { text: '1000 / T<sub>g,K</sub> [K<sup>-1</sup>]', standoff: 8 },
        range: [xLeft, xRight],
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor
      },
      yaxis: {
        title: { text: 'ln(f / 1 Hz) [-]', standoff: 8 },
        range: [yBottom, yTop],
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor
      }
    };

    Plotly.react('plot-arrhenius', traces, layout, PLOT_CONFIG);

    // Populate compact extracted-peaks table
    tbody.innerHTML = arr.points
      .map((p, idx) => {
        const dotCol = ptColors[idx];
        return `
          <tr>
            <td><span class="arrhenius-freq-cell"><span class="freq-dot" style="background:${dotCol}"></span>${p.freq} Hz</span></td>
            <td>${formatNum(p.tgPeakC, 2)}</td>
            <td>${formatNum(p.invT1000, 4)}</td>
            <td>${formatNum(p.lnFreq, 3)}</td>
            <td>${formatNum(p.tanDeltaPeak, 4)}</td>
          </tr>
        `;
      })
      .join('');
  }

  /**
   * Figure 3: Time-Domain Master Curve E(t) from Prony Series
   * Supports live multi-Ea comparison curves AND pinned snapshot curves!
   */
  function renderFig3(result) {
    const theme = getPlotTheme();
    const compareColors = getCompareColors();
    const { masterTime, prony } = result;
    const compareEas = parseCompareEas();
    const hasOverlays = compareEas.length > 0 || state.pinnedTimeCurves.length > 0;

    const traces = [
      {
        x: masterTime.timeRed,
        y: masterTime.eRelax,
        name: hasOverlays ? `E(t) (Eₐ = ${formatNum(state.ea, 0)} kJ/mol)` : 'Relaxationsmodul E(t)',
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.relaxLine, width: 2.8 },
        fill: (state.logY || hasOverlays) ? 'none' : 'tozeroy',
        fillcolor: theme.relaxFill,
        hovertemplate: `<b>E(t) (E<sub>a</sub>=${formatNum(state.ea, 0)} kJ/mol)</b><br>t/a<sub>T</sub> = %{x:.2e} s<br>E(t) = %{y:.2f} MPa<extra></extra>`
      },
      // Discrete Prony relaxation times tau_i projected onto E(tau_i)
      {
        x: prony.terms.map((t) => t.tau),
        y: prony.terms.map((t) =>
          window.DMTAMath.evalPronyTimeByLog10T(t.log10Tau, prony.eEq, prony.terms)
        ),
        name: 'Prony-Stützstellen τᵢ',
        type: 'scatter',
        mode: 'markers',
        marker: {
          color: theme.pronyDot,
          size: hasOverlays ? 4.5 : 5.5,
          opacity: hasOverlays ? 0.65 : 0.95,
          line: { color: theme.markerBorder, width: 0.8 }
        },
        hovertemplate: '<b>Prony τᵢ</b><br>τᵢ = %{x:.2e} s<br>E(τᵢ) = %{y:.2f} MPa<extra></extra>'
      }
    ];

    // Add live Ea comparison curves
    const freqEntries = getActiveFreqEntries();
    const frequencies = freqEntries.map((e) => e.freq);
    const eaCompareResults = [];

    compareEas.forEach((altEa, idx) => {
      const altRes = window.DMTAMath.generateDMTA({
        tStart: state.tStart,
        eStart: state.eStart,
        tEnd: state.tEnd,
        eEnd: state.eEnd,
        tgMax: state.tgMax,
        tgWidth: state.tgWidth,
        ea: altEa,
        tRef: state.tRef,
        beta: state.beta,
        secondaryStrength: state.secondaryStrength,
        nProny: state.nProny,
        maxLog10Tau: state.maxLog10Tau,
        nPoints: 80,
        noisePct: 0,
        frequencies
      });
      eaCompareResults.push({ ea: altEa, masterTime: altRes.masterTime });
      const col = compareColors[idx % compareColors.length];
      traces.push({
        x: altRes.masterTime.timeRed,
        y: altRes.masterTime.eRelax,
        name: `E(t) (Eₐ = ${formatNum(altEa, 0)} kJ/mol)`,
        type: 'scatter',
        mode: 'lines',
        line: { color: col, width: 2.2, dash: 'dash' },
        hovertemplate: `<b>E(t) (E<sub>a</sub>=${formatNum(altEa, 0)} kJ/mol)</b><br>t/a<sub>T</sub> = %{x:.2e} s<br>E(t) = %{y:.2f} MPa<extra></extra>`
      });
    });

    // Store latest comparison results for CSV export
    if (latestResult) {
      latestResult.eaCompareResults = eaCompareResults;
    }

    // Add user-pinned snapshot curves
    state.pinnedTimeCurves.forEach((pin, idx) => {
      const col = compareColors[(compareEas.length + idx) % compareColors.length];
      traces.push({
        x: pin.timeRed,
        y: pin.eRelax,
        name: `Gemerkt: ${pin.label}`,
        type: 'scatter',
        mode: 'lines',
        line: { color: col, width: 2.0, dash: 'dashdot' },
        hovertemplate: `<b>${pin.label}</b><br>t/a<sub>T</sub> = %{x:.2e} s<br>E(t) = %{y:.2f} MPa<extra></extra>`
      });
    });

    const layout = {
      font: { family: FONT_FAMILY, size: 12, color: theme.fontColor },
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 70, r: 24, t: 14, b: 74 },
      hovermode: 'closest',
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.22,
        xanchor: 'left',
        x: 0,
        font: { size: 11, color: theme.fontColor }
      },
      xaxis: {
        title: { text: 'Reduzierte Zeit t / a<sub>T</sub> [s]', standoff: 8 },
        type: 'log',
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        exponentformat: 'power',
        showexponent: 'all'
      },
      yaxis: {
        title: { text: 'Relaxationsmodul E(t) [MPa]', standoff: 8 },
        type: state.logY ? 'log' : 'linear',
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor,
        exponentformat: 'power',
        showexponent: 'all'
      }
    };

    Plotly.react('plot-master-time', traces, layout, PLOT_CONFIG);
  }

  /**
   * Figure 4: 1D Linear-Viscoelastic Stress-Strain Curve (0-3% strain) from Prony Series
   * Evaluated at constant strain rate epsDot at T_ref, with curve pinning for rate/parameter comparison.
   */
  function renderFig4(result) {
    const plotEl = $('plot-stress-strain');
    if (!plotEl) return;

    const theme = getPlotTheme();
    const compareColors = getCompareColors();
    const { prony } = result;

    const ss = window.DMTAMath.evalPronyStressStrain(
      state.strainRatePerSec,
      prony.eEq,
      prony.terms,
      3.0,
      151
    );

    if (latestResult) {
      latestResult.stressStrain = ss;
    }

    const rateLabel = formatStrainRateWithUnit(state.strainRatePerSec, state.strainRateUnit);
    const tRefStr = `${formatNum(state.tRef, 1)} °C`;
    const subEl = $('sub-fig4');
    if (subEl) {
      subEl.innerHTML =
        `Prony-Antwort bei T<sub>ref</sub> = ${tRefStr} &nbsp;|&nbsp; &epsilon;&#775; = ${rateLabel} ` +
        `(t<sub>3%</sub> = ${formatDuration(ss.totalTimeSec)}) &nbsp;|&nbsp; ` +
        `&sigma;<sub>3%</sub> = <strong>${formatNum(ss.sigmaEndMPa, 2)} MPa</strong> &nbsp;|&nbsp; ` +
        `E<sub>sec,3%</sub> = ${formatNum(ss.secantModulusEndMPa, 1)} MPa`;
    }

    const hasPins = state.pinnedStressStrainCurves.length > 0;
    const traces = [
      {
        x: ss.strainPct,
        y: ss.stressMPa,
        customdata: ss.timeSec.map((t, i) => [formatDuration(t), ss.tangentModulusMPa[i]]),
        name: `σ(ε) (ε̇ = ${rateLabel})`,
        type: 'scatter',
        mode: 'lines',
        line: { color: theme.stressLine, width: 2.8 },
        fill: hasPins ? 'none' : 'tozeroy',
        fillcolor: theme.stressFill,
        hovertemplate:
          `<b>σ(ε) (ε̇ = ${rateLabel})</b><br>` +
          'ε = %{x:.2f} %<br>' +
          'σ = %{y:.3f} MPa<br>' +
          't = %{customdata[0]}<br>' +
          'E<sub>tan</sub> = %{customdata[1]:.1f} MPa<extra></extra>'
      }
    ];

    state.pinnedStressStrainCurves.forEach((pin, idx) => {
      const col = compareColors[idx % compareColors.length];
      traces.push({
        x: pin.strainPct,
        y: pin.stressMPa,
        name: `Gemerkt: ${pin.label}`,
        type: 'scatter',
        mode: 'lines',
        line: { color: col, width: 2.1, dash: idx % 2 === 0 ? 'dash' : 'dashdot' },
        hovertemplate: `<b>${pin.label}</b><br>ε = %{x:.2f} %<br>σ = %{y:.3f} MPa<extra></extra>`
      });
    });

    const layout = {
      font: { family: FONT_FAMILY, size: 12, color: theme.fontColor },
      paper_bgcolor: theme.paperBg,
      plot_bgcolor: theme.plotBg,
      margin: { l: 72, r: 28, t: 16, b: 68 },
      hovermode: 'closest',
      legend: {
        orientation: 'h',
        yanchor: 'top',
        y: -0.20,
        xanchor: 'left',
        x: 0,
        font: { size: 11, color: theme.fontColor }
      },
      xaxis: {
        title: { text: 'Dehnung ε [%]', standoff: 8 },
        range: [0, 3],
        dtick: 0.5,
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor
      },
      yaxis: {
        title: { text: 'Spannung σ [MPa]', standoff: 8 },
        rangemode: 'tozero',
        gridcolor: theme.gridColor,
        zerolinecolor: theme.zeroLineColor
      }
    };

    Plotly.react('plot-stress-strain', traces, layout, PLOT_CONFIG);
  }

  /**
   * Populate the Prony parameters table and summary bar.
   */
  function renderPronyTable(result) {
    const { prony } = result;

    $('prony-meta-bar').innerHTML = `
      <span>T<sub>ref</sub>: <strong>${formatNum(state.tRef, 1)} °C</strong></span>
      <span>E<sub>a</sub>: <strong>${formatNum(state.ea, 1)} kJ/mol</strong></span>
      <span>E<sub>0</sub> = E(t&rarr;0): <strong>${formatNum(prony.eInst, 2)} MPa</strong></span>
      <span>E<sub>&infin;</sub> = E(t&rarr;&infin;): <strong>${formatNum(prony.eEq, 2)} MPa</strong></span>
      <span>&sum; g<sub>i</sub>: <strong>${formatNum(prony.sumGi, 5)}</strong></span>
      <span>g<sub>&infin;</sub>: <strong>${formatNum(prony.gInf, 5)}</strong></span>
      <span>Fit-Fehler (RMS / Max): <strong>${formatNum(prony.fitMetrics.rmsRelErrPct, 2)} % / ${formatNum(prony.fitMetrics.maxRelErrPct, 2)} %</strong></span>
    `;

    const maxG = Math.max(...prony.terms.map((t) => t.g), 1e-9);
    const tbody = $('prony-tbody');
    const rowsHtml = prony.terms
      .map((term) => {
        const pct = Math.max(0, Math.min(100, (term.g / maxG) * 100));
        return `
          <tr>
            <td>${term.index}</td>
            <td>${formatSci(term.tau, 4)}</td>
            <td>${term.e >= 0.01 ? formatNum(term.e, 3) : formatSci(term.e, 3)}</td>
            <td>${term.g >= 0.0001 ? formatNum(term.g, 6) : formatSci(term.g, 3)}</td>
            <td class="col-bar">
              <div class="spectrum-bar-bg" title="${(term.g * 100).toFixed(2)} % von E₀">
                <div class="spectrum-bar-fill" style="width:${pct.toFixed(1)}%"></div>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.innerHTML = rowsHtml;
  }

  /* ========================================================================
     Export Helpers (CSV, PNG, Clipboard)
     ======================================================================== */

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadCSV(filename, lines) {
    // Prefix UTF-8 BOM so Microsoft Excel renders German headers & units properly
    const content = '\uFEFF' + lines.join('\r\n');
    triggerDownload(filename, content, 'text/csv;charset=utf-8;');
    showToast(`CSV heruntergeladen: ${filename}`);
  }

  function downloadPNG(plotId, baseFilename) {
    const el = $(plotId);
    if (!el || typeof Plotly === 'undefined') return;
    const stamp = `Tref${state.tRef}C_Tg${state.tgMax}C`.replace(/\./g, 'p');
    Plotly.downloadImage(el, {
      format: 'png',
      width: 1400,
      height: 780,
      scale: 2,
      filename: `${baseFilename}_${stamp}`
    }).then(() => {
      showToast(`PNG heruntergeladen: ${baseFilename}_${stamp}.png`);
    }).catch(() => {
      showToast('PNG-Export fehlgeschlagen.');
    });
  }

  function exportFig1CSV() {
    if (!latestResult) return;
    const { result } = latestResult;
    const sweeps = result.tempSweeps;
    const headers = ['Temperatur_C'];
    sweeps.forEach((s) => {
      headers.push(`E_prime_${s.freq}Hz_MPa`, `E_double_prime_${s.freq}Hz_MPa`, `tan_delta_${s.freq}Hz`);
    });

    const lines = [
      `# Synthetische DMTA-Temperaturdaten (2K-PU) | Tg_max(1Hz)=${state.tgMax} C | FWHM=${state.tgWidth} C | Ea=${state.ea} kJ/mol | T_ref=${state.tRef} C`,
      headers.join(';')
    ];

    const n = result.temperatures.length;
    for (let i = 0; i < n; i++) {
      const row = [result.temperatures[i].toFixed(3)];
      sweeps.forEach((s) => {
        row.push(
          s.ePrime[i].toFixed(4),
          s.eDoublePrime[i].toFixed(4),
          s.tanDelta[i].toFixed(6)
        );
      });
      lines.push(row.join(';'));
    }

    downloadCSV('DMTA_Abb1_Temperaturdaten.csv', lines);
  }

  function exportFig2CSV() {
    if (!latestResult) return;
    const { masterFreq } = latestResult.result;
    const lines = [
      `# Masterkurve Frequenzdomaene bei T_ref=${state.tRef} C | Ea=${state.ea} kJ/mol | Tg_max(1Hz)=${state.tgMax} C`,
      'f_red_Hz;E_prime_HN_MPa;E_double_prime_HN_MPa;tan_delta_HN;E_prime_Prony_MPa;E_double_prime_Prony_MPa;tan_delta_Prony'
    ];

    for (let i = 0; i < masterFreq.freqRed.length; i++) {
      lines.push([
        masterFreq.freqRed[i].toExponential(6),
        masterFreq.ePrime[i].toFixed(4),
        masterFreq.eDoublePrime[i].toFixed(4),
        masterFreq.tanDelta[i].toFixed(6),
        masterFreq.pronyEPrime[i].toFixed(4),
        masterFreq.pronyEDoublePrime[i].toFixed(4),
        masterFreq.pronyTanDelta[i].toFixed(6)
      ].join(';'));
    }

    downloadCSV(`DMTA_Abb2_Masterkurve_Frequenz_Tref${state.tRef}C.csv`, lines);
  }

  function exportArrheniusCSV() {
    if (!latestResult || !latestResult.result.arrheniusFit) return;
    const arr = latestResult.result.arrheniusFit;
    if (!arr.valid) {
      showToast('Für den Arrhenius-Export bitte mindestens 2 Frequenzen aktivieren.');
      return;
    }
    const lines = [
      `# Arrhenius-Plot Lineare Regression aus tan-delta-Maxima | Ea_Soll=${arr.targetEaKjMol} kJ/mol | Ea_fit=${arr.eaFitKjMol.toFixed(3)} kJ/mol | Abw=${arr.relErrorPct.toFixed(3)} % | R2=${arr.r2.toFixed(6)} | Steigung_m=${arr.slope.toFixed(4)} K | Rauschen=${state.noisePct} %`,
      'Frequenz_Hz;ln_f;Tg_peak_C;Tg_peak_K;1000_durch_Tg_K;tan_delta_max;ln_f_Lin_Regression'
    ];
    arr.points.forEach((p) => {
      const pred = arr.slope * p.invT1000 + arr.intercept;
      lines.push([
        p.freq,
        p.lnFreq.toFixed(6),
        p.tgPeakC.toFixed(3),
        p.tgPeakK.toFixed(3),
        p.invT1000.toFixed(6),
        p.tanDeltaPeak.toFixed(6),
        pred.toFixed(6)
      ].join(';'));
    });
    downloadCSV(`DMTA_Abb2_Arrhenius_Regression_Ea${state.ea}.csv`, lines);
  }

  function exportFig3CSV() {
    if (!latestResult) return;
    const { masterTime } = latestResult.result;
    const extraEa = latestResult.eaCompareResults || [];
    const headers = [`t_red_Ea${state.ea}_s`, `E_t_Ea${state.ea}_MPa`];
    extraEa.forEach((c) => {
      headers.push(`t_red_Ea${c.ea}_s`, `E_t_Ea${c.ea}_MPa`);
    });
    const lines = [
      `# Masterkurve Zeitdomaene (Relaxationsmodul) bei T_ref=${state.tRef} C | Ea=${state.ea} kJ/mol`,
      headers.join(';')
    ];

    for (let i = 0; i < masterTime.timeRed.length; i++) {
      const row = [
        masterTime.timeRed[i].toExponential(6),
        masterTime.eRelax[i].toFixed(4)
      ];
      extraEa.forEach((c) => {
        row.push(
          c.masterTime.timeRed[i].toExponential(6),
          c.masterTime.eRelax[i].toFixed(4)
        );
      });
      lines.push(row.join(';'));
    }

    downloadCSV(`DMTA_Abb3_Masterkurve_Zeit_Tref${state.tRef}C.csv`, lines);
  }

  function exportFig4CSV() {
    if (!latestResult || !latestResult.stressStrain) return;
    const ss = latestResult.stressStrain;
    const rateStr = formatStrainRateWithUnit(state.strainRatePerSec, state.strainRateUnit);
    const headers = [
      'Dehnung_Prozent',
      'Dehnung_abs',
      'Zeit_s',
      'Spannung_MPa',
      'Tangentenmodul_MPa'
    ];
    state.pinnedStressStrainCurves.forEach((pin, idx) => {
      const safeTag = `Gemerkt_${idx + 1}`;
      headers.push(`${safeTag}_Spannung_MPa`);
    });

    const metaPinned = state.pinnedStressStrainCurves
      .map((p, idx) => `Gemerkt_${idx + 1}=(${p.label})`)
      .join(' | ');
    const lines = [
      `# 1D Spannungs-Dehnungs-Kurve (0-3%) aus Prony-Reihe | T_ref=${state.tRef} C | Dehnrate=${rateStr} (${state.strainRatePerSec.toExponential(4)} 1/s) | Ea=${state.ea} kJ/mol | Tg_max=${state.tgMax} C` +
        (metaPinned ? ` | ${metaPinned}` : ''),
      headers.join(';')
    ];

    for (let i = 0; i < ss.strainPct.length; i++) {
      const row = [
        ss.strainPct[i].toFixed(4),
        ss.strain[i].toFixed(6),
        ss.timeSec[i].toExponential(6),
        ss.stressMPa[i].toFixed(5),
        ss.tangentModulusMPa[i].toFixed(4)
      ];
      state.pinnedStressStrainCurves.forEach((pin) => {
        row.push(pin.stressMPa[i] !== undefined ? pin.stressMPa[i].toFixed(5) : '');
      });
      lines.push(row.join(';'));
    }

    const rateStamp = state.strainRatePerSec.toExponential(1).replace(/\./g, 'p').replace(/\+/g, '');
    downloadCSV(`DMTA_Abb4_Spannung_Dehnung_rate${rateStamp}_Tref${state.tRef}C.csv`, lines);
  }

  function exportPronyCSV() {
    if (!latestResult) return;
    const { prony } = latestResult.result;
    const lines = [
      `# Prony-Parameter bei T_ref=${state.tRef} C | Ea=${state.ea} kJ/mol | E_0=${prony.eInst.toFixed(4)} MPa | E_inf=${prony.eEq.toFixed(4)} MPa | g_inf=${prony.gInf.toFixed(6)}`,
      'Index;tau_i_s;E_i_MPa;g_i'
    ];

    prony.terms.forEach((t) => {
      lines.push([
        t.index,
        t.tau.toExponential(6),
        t.e.toFixed(6),
        t.g.toExponential(6)
      ].join(';'));
    });

    downloadCSV(`DMTA_Prony_Parameter_Tref${state.tRef}C.csv`, lines);
  }

  function copyToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg),
        () => fallbackCopy(text, successMsg)
      );
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
    } catch (_) {
      showToast('Kopieren in die Zwischenablage nicht möglich.');
    }
    document.body.removeChild(ta);
  }

  function copyPronyTSV() {
    if (!latestResult) return;
    const { prony } = latestResult.result;
    const lines = ['Index\ttau_i [s]\tE_i [MPa]\tg_i [-]'];
    prony.terms.forEach((t) => {
      lines.push(`${t.index}\t${t.tau.toExponential(6)}\t${t.e.toFixed(6)}\t${t.g.toExponential(6)}`);
    });
    copyToClipboard(lines.join('\n'), 'Prony-Tabelle für Excel kopiert.');
  }

  function copyPronyAbaqus() {
    if (!latestResult) return;
    const { prony } = latestResult.result;
    const lines = [
      `** Prony-Reihe bei T_ref = ${state.tRef} C, E_0 = ${prony.eInst.toFixed(2)} MPa, E_inf = ${prony.eEq.toFixed(2)} MPa`,
      '*VISCOELASTIC, TIME=PRONY'
    ];
    prony.terms.forEach((t) => {
      // Abaqus format: g_i_Prony, k_i_Prony (0 = bulk elastic), tau_i_Prony
      lines.push(`${t.g.toExponential(6)}, 0.0, ${t.tau.toExponential(6)}`);
    });
    copyToClipboard(lines.join('\n'), 'Abaqus *VISCOELASTIC-Block kopiert.');
  }

  /* ========================================================================
     Init
     ======================================================================== */
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(isDarkTheme(), false);
    syncInputsFromState();
    bindEvents();
    runSimulationAndRender();
  });
})();
