/**
 * Viscoelastic Math Engine for Synthetic DMTA Generation (Chalk-Filled 2K-PU)
 *
 * Physically causal (Kramers-Kronig exact) 3-mode linear viscoelastic model:
 *   E*(w) = E_eq
 *         + dE_alpha * W_HN(w * tau_alpha; alpha, beta)        [Primary glass transition (Tg)]
 *         + dE_beta  * W_CC(w * tau_beta;  alpha_beta)         [Glassy sub-Tg beta-relaxation]
 *         + dE_slow  * W_CC(w * tau_slow;  alpha_slow)         [Rubbery / CaCO3-interphase slow mode]
 *
 * Coupled with Arrhenius Time-Temperature Superposition (TTS) and
 * Lawson-Hanson Non-Negative Least Squares (NNLS) Generalized Maxwell (Prony) fitting.
 *
 * Works via classic <script> loading over file://, localhost, and NAS HTTP/HTTPS
 * in Firefox and Chrome with zero backend or build step.
 */
(function (global) {
  'use strict';

  const R_GAS = 8.314462618; // J / (mol * K)
  const KELVIN_OFFSET = 273.15;

  // Characteristic secondary-mode shape exponents for chalk-filled 2K-PU
  const ALPHA_BETA_MODE = 0.21; // Broad glassy sub-Tg beta-relaxation (smooth shoulder, no artificial valley)
  const ALPHA_SLOW_MODE = 0.22; // Broad rubbery / filler-interphase slow relaxation

  /**
   * Arrhenius shift factor ln(a_T) relative to T_ref.
   * ln(a_T) = (Ea * 1000 / R) * (1/T_K - 1/T_ref_K)
   */
  function lnShiftFactor(tempC, tRefC, eaKjMol) {
    const tK = tempC + KELVIN_OFFSET;
    const tRefK = tRefC + KELVIN_OFFSET;
    return ((eaKjMol * 1000) / R_GAS) * (1 / tK - 1 / tRefK);
  }

  /**
   * Dimensionless Havriliak-Negami relaxation function W_HN(u; alpha, beta)
   * for u = ln(omega * tau):
   *   W_HN(u) = 1 - [1 + (i * exp(u))^alpha]^(-beta) = wRe(u) + i * wIm(u)
   * Note: Cole-Cole is the exact special case beta = 1.
   */
  function hnDimensionless(u, alpha, beta) {
    const au = alpha * u;
    if (au > 60) {
      return { wRe: 1, wIm: 0 };
    }
    if (au < -60) {
      return { wRe: 0, wIm: 0 };
    }
    const r = Math.exp(au);
    const halfPiAlpha = 0.5 * Math.PI * alpha;
    const x = 1 + r * Math.cos(halfPiAlpha);
    const y = r * Math.sin(halfPiAlpha);
    const absZ = Math.hypot(x, y);
    const phi = Math.atan2(y, x);
    const m = Math.pow(absZ, -beta);
    const bPhi = beta * phi;
    const wRe = 1 - m * Math.cos(bPhi);
    const wIm = m * Math.sin(bPhi);
    return {
      wRe: Math.max(0, Math.min(1, wRe)),
      wIm: Math.max(0, wIm)
    };
  }

  /**
   * Evaluate the full 3-mode causal complex modulus at u = ln(omega * tau_alpha).
   *
   * Because all 3 modes share the same Arrhenius shift factor a_T(T) (thermorheologically simple),
   * their log-frequency offsets duBeta (> 0, cold/high-f) and duSlow (< 0, warm/low-f)
   * are constant in u-space, guaranteeing exact TTS collapse onto one master curve!
   */
  function evalModelByU(u, model) {
    const wA = hnDimensionless(u, model.alpha, model.beta);
    let ePrime = model.eEq + model.dEAlpha * wA.wRe;
    let eDoublePrime = model.dEAlpha * wA.wIm;

    if (model.dEBeta > 0) {
      const wB = hnDimensionless(u - model.duBeta, model.alphaBeta, 1.0);
      ePrime += model.dEBeta * wB.wRe;
      eDoublePrime += model.dEBeta * wB.wIm;
    }

    if (model.dESlow > 0) {
      const wS = hnDimensionless(u - model.duSlow, model.alphaSlow, 1.0);
      ePrime += model.dESlow * wS.wRe;
      eDoublePrime += model.dESlow * wS.wIm;
    }

    const tanDelta = ePrime > 0 ? eDoublePrime / ePrime : 0;
    return { ePrime, eDoublePrime, tanDelta };
  }

  /**
   * Backwards-compatible helper for single-mode HN evaluation.
   */
  function evalHNByU(u, e0, eInf, alpha, beta) {
    const { wRe, wIm } = hnDimensionless(u, alpha, beta);
    const deltaE = eInf - e0;
    const ePrime = e0 + deltaE * wRe;
    const eDoublePrime = deltaE * wIm;
    const tanDelta = ePrime > 0 ? eDoublePrime / ePrime : 0;
    return { ePrime, eDoublePrime, tanDelta, wRe, wIm };
  }

  /**
   * Build a trial 3-mode model object for a given alpha, using current (eEq, dEAlpha, dEBeta, dESlow)
   * and Arrhenius offsets (duBeta, duSlow) anchored relative to u_peak.
   */
  function findPrimaryTanPeakU(model) {
    const evalTan = (u) => evalModelByU(u, model).tanDelta;

    // Scan around the primary alpha-transition (centered near u ~ 0 to -10/alpha)
    const uMin = -Math.max(22, 16 / Math.max(model.alpha, 0.08));
    const uMax = Math.max(12, 8 / Math.max(model.alpha, 0.08));
    const steps = 180;
    const du = (uMax - uMin) / steps;
    let bestU = 0;
    let bestVal = -1;
    for (let i = 0; i <= steps; i++) {
      const u = uMin + i * du;
      const val = evalTan(u);
      if (val > bestVal) {
        bestVal = val;
        bestU = u;
      }
    }

    // Golden-section search refinement
    let a = bestU - 2 * du;
    let b = bestU + 2 * du;
    const gr = (Math.sqrt(5) - 1) / 2;
    let c = b - gr * (b - a);
    let d = a + gr * (b - a);
    let fc = evalTan(c);
    let fd = evalTan(d);

    for (let iter = 0; iter < 55; iter++) {
      if (fc < fd) {
        a = c;
        c = d;
        fc = fd;
        d = a + gr * (b - a);
        fd = evalTan(d);
      } else {
        b = d;
        d = c;
        fd = fc;
        c = b - gr * (b - a);
        fc = evalTan(c);
      }
    }

    const uPeak = 0.5 * (a + b);
    return { uPeak, tanPeak: evalTan(uPeak) };
  }

  /**
   * Compute FWHM in [°C] of the combined tanDelta(T) peak at 1 Hz for a given candidate alpha.
   */
  function computeCombinedFWHM(baseModel, alpha, tgMaxC, eaKjMol, deltaUBetaRel, deltaUSlowRel) {
    // First locate approximate alpha-peak to anchor secondary modes relative to Tg_max
    const trialAlphaOnly = {
      eEq: baseModel.eEq,
      dEAlpha: baseModel.dEAlpha,
      dEBeta: 0,
      dESlow: 0,
      alpha,
      beta: baseModel.beta,
      alphaBeta: ALPHA_BETA_MODE,
      alphaSlow: ALPHA_SLOW_MODE,
      duBeta: 0,
      duSlow: 0
    };
    const approxPeak = findPrimaryTanPeakU(trialAlphaOnly).uPeak;

    const fullTrial = {
      ...baseModel,
      alpha,
      duBeta: approxPeak + deltaUBetaRel,
      duSlow: approxPeak + deltaUSlowRel
    };

    const { uPeak, tanPeak } = findPrimaryTanPeakU(fullTrial);
    const halfTarget = 0.5 * tanPeak;
    const evalTan = (u) => evalModelByU(u, fullTrial).tanDelta;

    // March outwards from uPeak to bracket the first half-maximum crossing on each side
    const stepSize = Math.max(0.25, 0.35 / Math.max(alpha, 0.1));

    // Left (u < uPeak => higher T)
    let uL = uPeak;
    let prevUL = uPeak;
    for (let k = 0; k < 200; k++) {
      prevUL = uL;
      uL -= stepSize * (1 + 0.04 * k);
      if (evalTan(uL) <= halfTarget) break;
    }
    let lo = uL;
    let hi = prevUL;
    for (let i = 0; i < 42; i++) {
      const mid = 0.5 * (lo + hi);
      if (evalTan(mid) > halfTarget) hi = mid;
      else lo = mid;
    }
    const uLeftHalf = 0.5 * (lo + hi);

    // Right (u > uPeak => lower T)
    let uR = uPeak;
    let prevUR = uPeak;
    for (let k = 0; k < 200; k++) {
      prevUR = uR;
      uR += stepSize * (1 + 0.04 * k);
      if (evalTan(uR) <= halfTarget) break;
    }
    lo = prevUR;
    hi = uR;
    for (let i = 0; i < 42; i++) {
      const mid = 0.5 * (lo + hi);
      if (evalTan(mid) > halfTarget) lo = mid;
      else hi = mid;
    }
    const uRightHalf = 0.5 * (lo + hi);

    // Inverse Arrhenius conversion back to °C
    const invTgK = 1 / (tgMaxC + KELVIN_OFFSET);
    const coeff = R_GAS / (eaKjMol * 1000);

    const invTHigh = invTgK + coeff * (uLeftHalf - uPeak);
    const invTLow = invTgK + coeff * (uRightHalf - uPeak);

    if (invTHigh <= 1e-4 || invTLow <= 1e-4) {
      return { fwhm: 1e6, uPeak, tanPeak, duBeta: fullTrial.duBeta, duSlow: fullTrial.duSlow };
    }

    const tHighC = 1 / invTHigh - KELVIN_OFFSET;
    const tLowC = 1 / invTLow - KELVIN_OFFSET;
    return {
      fwhm: tHighC - tLowC,
      uPeak,
      tanPeak,
      duBeta: fullTrial.duBeta,
      duSlow: fullTrial.duSlow
    };
  }

  /**
   * Calibrate the 3-mode causal 2K-PU viscoelastic model to user inputs:
   *   - T_start, E'_start (at 1 Hz)
   *   - T_end, E'_end (at 1 Hz)
   *   - Tg_max (tanDelta peak at 1 Hz)
   *   - Tg_width (FWHM of tanDelta at 1 Hz)
   *   - Ea (kJ/mol), T_ref (°C), beta (HN asymmetry), secondaryStrength (0..2, default 1.0)
   */
  function calibrateHNModel(params) {
    const {
      tStart,
      eStart,
      tEnd,
      eEnd,
      tgMax,
      tgWidth,
      ea,
      tRef,
      beta
    } = params;

    // Realistic chalk-filled 2K-PU glassy beta-relaxation & rubbery interphase damping strength
    const secScale = isFinite(Number(params.secondaryStrength)) ? Math.max(0, Math.min(2, Number(params.secondaryStrength))) : 1.0;

    // Anchor glassy beta-relaxation in the cold glassy zone and slow mode in the warm rubbery zone
    const tBetaC = Math.max(tStart + 4, Math.min(tgMax - 55, tStart + 0.18 * (tgMax - tStart)));
    const tSlowC = Math.min(tEnd, Math.max(tgMax + 65, tEnd - 8));

    // Arrhenius log-frequency offsets relative to u_peak at Tg_max (independent of T_ref!)
    const deltaUBetaRel = Math.max(
      4.5,
      ((ea * 1000) / R_GAS) * (1 / (Math.max(-250, tBetaC) + KELVIN_OFFSET) - 1 / (tgMax + KELVIN_OFFSET))
    );
    const deltaUSlowRel = Math.min(
      -5.5,
      ((ea * 1000) / R_GAS) * (1 / (tSlowC + KELVIN_OFFSET) - 1 / (tgMax + KELVIN_OFFSET))
    );

    // Well-localized broad Cole-Cole secondary modes (prevent bleeding into opposite plateau)
    const alphaBetaMode = Math.max(0.18, Math.min(0.28, 3.0 / Math.max(deltaUBetaRel, 6.0)));
    const alphaSlowMode = Math.max(0.18, Math.min(0.26, 2.8 / Math.max(Math.abs(deltaUSlowRel), 6.0)));

    // Realistic secondary mode moduli for chalk-filled 2K-PU
    const dEBeta = secScale * 0.17 * (eStart - eEnd);
    const dESlow = secScale * 0.22 * eEnd;

    let eEq = Math.max(0.55 * eEnd, eEnd - 0.5 * dESlow);
    let dEAlpha = Math.max(0.2 * (eStart - eEnd), eStart - eEnd - 0.5 * dEBeta);
    let alpha = 0.5;
    let uPeak = 0;
    let tanPeak = 0.5;
    let achievedFwhm = tgWidth;
    let duBeta = deltaUBetaRel;
    let duSlow = deltaUSlowRel;
    let warning = null;

    const alphaMin = 0.06;
    const alphaMax = 1.0;

    // 4 fixed-point iterations couple boundary matching (E'_Anfang, E'_Ende) with FWHM matching (alpha)
    for (let outer = 0; outer < 4; outer++) {
      const baseModel = {
        eEq,
        dEAlpha,
        dEBeta,
        dESlow,
        beta,
        alphaBeta: alphaBetaMode,
        alphaSlow: alphaSlowMode
      };

      const atMax = computeCombinedFWHM(baseModel, alphaMax, tgMax, ea, deltaUBetaRel, deltaUSlowRel);
      const atMin = computeCombinedFWHM(baseModel, alphaMin, tgMax, ea, deltaUBetaRel, deltaUSlowRel);

      if (tgWidth <= atMax.fwhm) {
        alpha = alphaMax;
        uPeak = atMax.uPeak;
        tanPeak = atMax.tanPeak;
        duBeta = atMax.duBeta;
        duSlow = atMax.duSlow;
        achievedFwhm = atMax.fwhm;
        warning = `Physikalische Untergrenze für Tg-Breite bei Ea=${ea} kJ/mol erreicht (min. FWHM ≈ ${atMax.fwhm.toFixed(1)} °C).`;
      } else if (tgWidth >= atMin.fwhm) {
        alpha = alphaMin;
        uPeak = atMin.uPeak;
        tanPeak = atMin.tanPeak;
        duBeta = atMin.duBeta;
        duSlow = atMin.duSlow;
        achievedFwhm = atMin.fwhm;
        warning = `Physikalische Obergrenze für Tg-Breite erreicht (max. FWHM ≈ ${atMin.fwhm.toFixed(1)} °C).`;
      } else {
        let lo = alphaMin;
        let hi = alphaMax;
        let res = atMax;
        for (let iter = 0; iter < 30; iter++) {
          const mid = 0.5 * (lo + hi);
          res = computeCombinedFWHM(baseModel, mid, tgMax, ea, deltaUBetaRel, deltaUSlowRel);
          if (res.fwhm > tgWidth) lo = mid;
          else hi = mid;
        }
        alpha = 0.5 * (lo + hi);
        uPeak = res.uPeak;
        tanPeak = res.tanPeak;
        duBeta = res.duBeta;
        duSlow = res.duSlow;
        achievedFwhm = res.fwhm;
        warning = null;
      }

      // Exact boundary matching at T_start and T_end (1 Hz)
      const lnAtTg = lnShiftFactor(tgMax, tRef, ea);
      const lnTau0Tmp = uPeak - Math.log(2 * Math.PI) - lnAtTg;

      const uStart = Math.log(2 * Math.PI) + lnShiftFactor(tStart, tRef, ea) + lnTau0Tmp;
      const uEnd = Math.log(2 * Math.PI) + lnShiftFactor(tEnd, tRef, ea) + lnTau0Tmp;

      const wA1 = hnDimensionless(uStart, alpha, beta).wRe;
      const wA2 = hnDimensionless(uEnd, alpha, beta).wRe;

      const secStart =
        dEBeta * hnDimensionless(uStart - duBeta, alphaBetaMode, 1.0).wRe +
        dESlow * hnDimensionless(uStart - duSlow, alphaSlowMode, 1.0).wRe;
      const secEnd =
        dEBeta * hnDimensionless(uEnd - duBeta, alphaBetaMode, 1.0).wRe +
        dESlow * hnDimensionless(uEnd - duSlow, alphaSlowMode, 1.0).wRe;

      const targetA1 = eStart - secStart;
      const targetA2 = eEnd - secEnd;

      if (wA1 - wA2 > 0.15) {
        const dEAlphaCand = (targetA1 - targetA2) / (wA1 - wA2);
        const eEqCand = targetA2 - dEAlphaCand * wA2;
        if (eEqCand > 0.5 * eEnd && dEAlphaCand > 0.1 * (eStart - eEnd) && dEAlphaCand < 8 * eStart) {
          eEq = eEqCand;
          dEAlpha = dEAlphaCand;
        } else {
          eEq = Math.max(0.5 * eEnd, Math.min(eEnd, eEqCand));
          dEAlpha = Math.max(0.2 * (eStart - eEnd), Math.min(3 * eStart, dEAlphaCand));
          if (!warning) {
            warning = 'T_Anfang oder T_Ende liegt sehr nah an Tg – Randmodule wurden physikalisch begrenzt.';
          }
        }
      }
    }

    const lnAtTgFinal = lnShiftFactor(tgMax, tRef, ea);
    const lnTau0 = uPeak - Math.log(2 * Math.PI) - lnAtTgFinal;
    const eInfTotal = eEq + dEAlpha + dEBeta + dESlow;

    return {
      e0: eEq,
      eEq,
      eInf: eInfTotal,
      dEAlpha,
      dEBeta,
      dESlow,
      alpha,
      beta,
      alphaBeta: alphaBetaMode,
      alphaSlow: alphaSlowMode,
      duBeta,
      duSlow,
      lnTau0,
      uPeak,
      tanPeak,
      achievedFwhm,
      warning
    };
  }

  /**
   * Solve dense linear system M * x = b via Gaussian elimination with partial pivoting.
   */
  function solveLinearSystem(M, b) {
    const n = b.length;
    const A = new Array(n);
    const rhs = b.slice();
    for (let i = 0; i < n; i++) {
      A[i] = M[i].slice();
    }

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxAbs = Math.abs(A[col][col]);
      for (let row = col + 1; row < n; row++) {
        const v = Math.abs(A[row][col]);
        if (v > maxAbs) {
          maxAbs = v;
          pivotRow = row;
        }
      }
      if (maxAbs < 1e-18) {
        A[col][col] = 1e-18;
      } else if (pivotRow !== col) {
        const tmp = A[col];
        A[col] = A[pivotRow];
        A[pivotRow] = tmp;
        const tmpB = rhs[col];
        rhs[col] = rhs[pivotRow];
        rhs[pivotRow] = tmpB;
      }

      const pivot = A[col][col];
      for (let row = col + 1; row < n; row++) {
        const factor = A[row][col] / pivot;
        if (factor === 0) continue;
        for (let k = col; k < n; k++) {
          A[row][k] -= factor * A[col][k];
        }
        rhs[row] -= factor * rhs[col];
      }
    }

    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = rhs[i];
      for (let k = i + 1; k < n; k++) {
        sum -= A[i][k] * x[k];
      }
      x[i] = sum / A[i][i];
    }
    return x;
  }

  /**
   * Lawson-Hanson Non-Negative Least Squares (NNLS):
   *   minimize || A * x - b ||_2^2  subject to x >= 0
   */
  function nnls(A, b) {
    const m = A.length;
    const n = A[0].length;

    const G = Array.from({ length: n }, () => new Float64Array(n));
    const g = new Float64Array(n);

    for (let r = 0; r < m; r++) {
      const row = A[r];
      const br = b[r];
      for (let j = 0; j < n; j++) {
        const aj = row[j];
        if (aj === 0) continue;
        g[j] += aj * br;
        for (let k = j; k < n; k++) {
          G[j][k] += aj * row[k];
        }
      }
    }
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < j; k++) {
        G[j][k] = G[k][j];
      }
    }

    const x = new Float64Array(n);
    const passive = new Uint8Array(n);
    const maxIter = 5 * n + 60;

    for (let iter = 0; iter < maxIter; iter++) {
      let maxW = 0;
      let maxIdx = -1;
      for (let j = 0; j < n; j++) {
        if (passive[j]) continue;
        let gx = 0;
        const Gj = G[j];
        for (let k = 0; k < n; k++) {
          gx += Gj[k] * x[k];
        }
        const wj = g[j] - gx;
        if (wj > maxW) {
          maxW = wj;
          maxIdx = j;
        }
      }

      if (maxIdx === -1 || maxW <= 1e-12) {
        break;
      }

      passive[maxIdx] = 1;

      for (let inner = 0; inner < maxIter; inner++) {
        const pIndices = [];
        for (let j = 0; j < n; j++) {
          if (passive[j]) pIndices.push(j);
        }
        const pLen = pIndices.length;
        if (pLen === 0) break;

        const subG = Array.from({ length: pLen }, () => new Float64Array(pLen));
        const subg = new Float64Array(pLen);
        for (let i = 0; i < pLen; i++) {
          const pi = pIndices[i];
          subg[i] = g[pi];
          for (let j = 0; j < pLen; j++) {
            subG[i][j] = G[pi][pIndices[j]];
          }
          subG[i][i] += 1e-14 * (1 + subG[i][i]);
        }

        const sP = solveLinearSystem(subG, subg);

        let allPositive = true;
        for (let i = 0; i < pLen; i++) {
          if (sP[i] <= 0) {
            allPositive = false;
            break;
          }
        }

        if (allPositive) {
          x.fill(0);
          for (let i = 0; i < pLen; i++) {
            x[pIndices[i]] = sP[i];
          }
          break;
        }

        let stepAlpha = Infinity;
        for (let i = 0; i < pLen; i++) {
          if (sP[i] <= 0) {
            const xi = x[pIndices[i]];
            const ratio = xi / (xi - sP[i]);
            if (ratio < stepAlpha) stepAlpha = ratio;
          }
        }
        if (!isFinite(stepAlpha)) stepAlpha = 0;

        for (let i = 0; i < pLen; i++) {
          const pi = pIndices[i];
          const nextVal = x[pi] + stepAlpha * (sP[i] - x[pi]);
          if (nextVal <= 1e-14) {
            x[pi] = 0;
            passive[pi] = 0;
          } else {
            x[pi] = nextVal;
          }
        }
      }
    }

    return x;
  }

  /**
   * Fit an N-term Generalized Maxwell (Prony) series to the calibrated 3-mode model at T_ref,
   * spanning the full Ea-shifted master-curve window AND extended long relaxation times up to 10^maxLog10Tau s.
   */
  function fitPronySeries(model, nTerms, log10FreqPlotMin, log10FreqPlotMax, maxLog10Tau) {
    const { eEq, eInf, lnTau0 } = model;
    const deltaE = eInf - eEq;
    const targetMaxLog10Tau = isFinite(maxLog10Tau) ? maxLog10Tau : 10;

    // Exact reciprocal time boundaries of the Arrhenius-shifted master curve
    const log10TimeDataMin = -(log10FreqPlotMax + Math.log10(2 * Math.PI));
    const log10TimeDataMax = -(log10FreqPlotMin + Math.log10(2 * Math.PI));

    // Place relaxation times via smooth spectral-density quantiles across [log10TauMin, log10TauMax]:
    //   density(lt) = |d(ln E') / d(log10 w)| + baseDensity
    // This packs tau_i tightly (~0.4-0.65 dec/term) wherever E(t) drops steeply (eliminating staircase
    // Prony ripples completely!) while still keeping smooth glassy and long-time coverage up to 10^10 s.
    const log10TauMin = log10TimeDataMin - 0.8;
    const log10TauMax = Math.max(targetMaxLog10Tau, Math.min(log10TimeDataMax + 0.5, targetMaxLog10Tau + 4));

    const nDensity = 320;
    const dLt = (log10TauMax - log10TauMin) / (nDensity - 1);
    const cumDensity = new Float64Array(nDensity);
    const lnEpGrid = new Float64Array(nDensity);

    for (let i = 0; i < nDensity; i++) {
      const lt = log10TauMin + i * dLt;
      const u = (-lt) * Math.LN10 + lnTau0;
      lnEpGrid[i] = Math.log(Math.max(evalModelByU(u, model).ePrime, 1e-6));
    }

    // Baseline floor guarantees ~35% of terms spread across glassy & long-time plateaus (up to 10^10 s)
    let totalSlopeIntegral = 0;
    const slopes = new Float64Array(nDensity);
    for (let i = 0; i < nDensity; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(nDensity - 1, i + 1);
      const slope = Math.abs(lnEpGrid[iNext] - lnEpGrid[iPrev]) / Math.max((iNext - iPrev) * dLt, 1e-6);
      slopes[i] = slope;
      if (i > 0) totalSlopeIntegral += 0.5 * (slopes[i - 1] + slopes[i]) * dLt;
    }

    const totalSpan = Math.max(log10TauMax - log10TauMin, 1);
    // Weight slope ~58% and uniform baseline ~42% (keeps dense ripple-free alpha-core AND full glassy/10^10 s accuracy)
    const baseFloor = (0.75 * totalSlopeIntegral) / totalSpan;
    cumDensity[0] = 0;
    for (let i = 1; i < nDensity; i++) {
      const w0 = slopes[i - 1] + baseFloor;
      const w1 = slopes[i] + baseFloor;
      cumDensity[i] = cumDensity[i - 1] + 0.5 * (w0 + w1) * dLt;
    }
    const totalWeight = cumDensity[nDensity - 1];

    const log10Taus = new Float64Array(nTerms);
    const taus = new Float64Array(nTerms);
    for (let j = 0; j < nTerms; j++) {
      if (j === 0) {
        log10Taus[j] = log10TauMin;
      } else if (j === nTerms - 1) {
        log10Taus[j] = log10TauMax;
      } else {
        const targetCum = (j / (nTerms - 1)) * totalWeight;
        // Binary search in cumDensity
        let lo = 0;
        let hi = nDensity - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (cumDensity[mid] < targetCum) lo = mid;
          else hi = mid;
        }
        const denom = Math.max(cumDensity[hi] - cumDensity[lo], 1e-12);
        const frac = (targetCum - cumDensity[lo]) / denom;
        log10Taus[j] = log10TauMin + (lo + frac) * dLt;
      }
      taus[j] = Math.pow(10, log10Taus[j]);
    }

    // Collocation frequency grid densely sampling every interval between Prony relaxation times
    const lwList = [];
    for (let i = 0; i < nTerms; i++) {
      const base = -log10Taus[i];
      lwList.push(base);
      if (i < nTerms - 1) {
        const nextBase = -log10Taus[i + 1];
        for (let sub = 1; sub <= 5; sub++) {
          lwList.push(base + (sub / 6) * (nextBase - base));
        }
      }
    }
    lwList.push(-log10TauMax - 0.5, -log10TauMin + 0.5, -log10TauMin + 1.0);

    const nFreq = lwList.length;
    const nSmooth = Math.max(0, nTerms - 2);
    const totalRows = 2 * nFreq + nSmooth;
    // Column 0 = E_eq (effective long-time plateau beyond tau_max), Columns 1..nTerms = E_1..E_N
    const nCols = nTerms + 1;
    const A = new Array(totalRows);
    const b = new Float64Array(totalRows);

    let rowIdx = 0;

    for (let k = 0; k < nFreq; k++) {
      const lw = lwList[k];
      const u = lw * Math.LN10 + lnTau0;
      const target = evalModelByU(u, model);

      // Uniform relative weighting across ALL decades (glassy plateau, Tg transition, and 10^10 s tail)
      const weightEp = 1.6 / Math.max(target.ePrime, eEq * 0.5);
      const weightEpp = 1.1 / Math.max(target.eDoublePrime, 0.01 * target.ePrime);

      const rowEp = new Float64Array(nCols);
      const rowEpp = new Float64Array(nCols);
      // Column 0: equilibrium spring E_eq contributes 1 to E' and 0 to E''
      rowEp[0] = weightEp;
      rowEpp[0] = 0;

      for (let j = 0; j < nTerms; j++) {
        const log10X = lw + log10Taus[j];
        if (log10X > 8) {
          rowEp[j + 1] = weightEp;
          rowEpp[j + 1] = 0;
        } else if (log10X < -8) {
          rowEp[j + 1] = 0;
          rowEpp[j + 1] = 0;
        } else {
          const x = Math.pow(10, log10X);
          const x2 = x * x;
          const denom = 1 + x2;
          rowEp[j + 1] = (x2 / denom) * weightEp;
          rowEpp[j + 1] = (x / denom) * weightEpp;
        }
      }

      A[rowIdx] = rowEp;
      b[rowIdx] = target.ePrime * weightEp;
      rowIdx++;

      A[rowIdx] = rowEpp;
      b[rowIdx] = target.eDoublePrime * weightEpp;
      rowIdx++;
    }

    // Gentle 2nd-difference smoothing on E_1..E_N against oscillatory gaps in the discrete spectrum
    const smoothLambda = 0.001 / Math.max(deltaE, 1e-6);
    for (let j = 1; j < nTerms - 1; j++) {
      const rowSm = new Float64Array(nCols);
      rowSm[j] = smoothLambda;
      rowSm[j + 1] = -2 * smoothLambda;
      rowSm[j + 2] = smoothLambda;
      A[rowIdx] = rowSm;
      b[rowIdx] = 0;
      rowIdx++;
    }

    const sol = nnls(A, b);
    const eEqFit = Math.max(eEq * 0.5, sol[0]);
    const eWeights = sol.subarray(1);

    let sumEi = 0;
    for (let j = 0; j < nTerms; j++) {
      sumEi += eWeights[j];
    }
    const eInst = eEqFit + sumEi;

    const terms = [];
    let sumGi = 0;
    for (let j = 0; j < nTerms; j++) {
      const gi = eInst > 0 ? eWeights[j] / eInst : 0;
      sumGi += gi;
      terms.push({
        index: j + 1,
        tau: taus[j],
        log10Tau: log10Taus[j],
        e: eWeights[j],
        g: gi
      });
    }

    // Evaluate fit quality across the master curve frequency window
    const evalMin = isFinite(log10FreqPlotMin) ? log10FreqPlotMin : -log10TauMax - Math.log10(2 * Math.PI);
    const evalMax = isFinite(log10FreqPlotMax) ? log10FreqPlotMax : -log10TauMin - Math.log10(2 * Math.PI);
    const nEval = 120;
    let sumRelSqEp = 0;
    let maxRelErrEp = 0;
    let ssResLog = 0;
    let ssTotLog = 0;
    const logVals = [];

    for (let k = 0; k < nEval; k++) {
      const lf = evalMin + (k / (nEval - 1)) * (evalMax - evalMin);
      const lw = lf + Math.log10(2 * Math.PI);
      const u = lw * Math.LN10 + lnTau0;
      const target = evalModelByU(u, model);
      const pr = evalPronyFrequencyByLog10W(lw, eEqFit, terms);
      const relErr = Math.abs(pr.ePrime - target.ePrime) / Math.max(target.ePrime, 1e-6);
      sumRelSqEp += relErr * relErr;
      if (relErr > maxRelErrEp) maxRelErrEp = relErr;

      const lTgt = Math.log10(Math.max(target.ePrime, 1e-9));
      const lPr = Math.log10(Math.max(pr.ePrime, 1e-9));
      ssResLog += (lTgt - lPr) * (lTgt - lPr);
      logVals.push(lTgt);
    }
    const meanLog = logVals.reduce((s, v) => s + v, 0) / logVals.length;
    for (let k = 0; k < logVals.length; k++) {
      ssTotLog += (logVals[k] - meanLog) * (logVals[k] - meanLog);
    }

    return {
      eEq: eEqFit,
      eInst,
      sumGi,
      gInf: eInst > 0 ? eEqFit / eInst : 1,
      log10TauMin,
      log10TauMax,
      terms,
      fitMetrics: {
        rmsRelErrPct: Math.sqrt(sumRelSqEp / nEval) * 100,
        maxRelErrPct: maxRelErrEp * 100,
        r2Log: ssTotLog > 1e-12 ? Math.max(0, 1 - ssResLog / ssTotLog) : 1
      }
    };
  }

  /**
   * Evaluate Prony series in frequency domain using log10(omega).
   */
  function evalPronyFrequencyByLog10W(log10W, eEq, terms) {
    let ePrime = eEq;
    let eDoublePrime = 0;
    for (let i = 0; i < terms.length; i++) {
      const term = terms[i];
      if (term.e === 0) continue;
      const log10X = log10W + term.log10Tau;
      if (log10X > 8) {
        ePrime += term.e;
      } else if (log10X > -8) {
        const x = Math.pow(10, log10X);
        const x2 = x * x;
        const denom = 1 + x2;
        ePrime += (term.e * x2) / denom;
        eDoublePrime += (term.e * x) / denom;
      }
    }
    const tanDelta = ePrime > 0 ? eDoublePrime / ePrime : 0;
    return { ePrime, eDoublePrime, tanDelta };
  }

  /**
   * Evaluate Prony relaxation modulus E(t) in time domain using log10(t).
   */
  function evalPronyTimeByLog10T(log10T, eEq, terms) {
    let eT = eEq;
    for (let i = 0; i < terms.length; i++) {
      const term = terms[i];
      if (term.e === 0) continue;
      const log10Ratio = log10T - term.log10Tau;
      if (log10Ratio < -8) {
        eT += term.e;
      } else if (log10Ratio < 2.2) {
        const ratio = Math.pow(10, log10Ratio);
        eT += term.e * Math.exp(-ratio);
      }
    }
    return eT;
  }

  /**
   * Evaluate 1D linear viscoelastic stress-strain curve sigma(eps) under constant strain rate
   * epsDot [1/s] from 0 to maxStrainPct [%] (default 3%) using the fitted Prony series at T_ref:
   *
   *   sigma(eps) = E_eq * eps + sum_{i=1}^N E_i * epsDot * tau_i * (1 - exp(-eps / (epsDot * tau_i)))
   *   E_tan(eps) = d(sigma)/d(eps) = E(t = eps / epsDot)
   *
   * Uses expm1 / Taylor asymptotics to avoid catastrophic cancellation at extreme tau_i or epsDot.
   */
  function evalPronyStressStrain(strainRatePerSec, eEq, terms, maxStrainPct, nPoints) {
    const epsDot = Math.max(1e-12, Number(strainRatePerSec) || 0.01);
    const maxPct = isFinite(Number(maxStrainPct)) && Number(maxStrainPct) > 0 ? Number(maxStrainPct) : 3.0;
    const count = Math.max(20, Math.min(600, Math.round(Number(nPoints) || 151)));

    const strainPct = new Array(count);
    const strain = new Array(count);
    const timeSec = new Array(count);
    const stressMPa = new Array(count);
    const tangentModulusMPa = new Array(count);

    for (let k = 0; k < count; k++) {
      const pct = (k / (count - 1)) * maxPct;
      const eps = pct / 100;
      const t = eps / epsDot;

      let sigma = eEq * eps;
      let eTan = eEq;

      for (let i = 0; i < terms.length; i++) {
        const term = terms[i];
        if (term.e === 0) continue;
        const tau = term.tau;
        const x = t / tau; // = eps / (epsDot * tau)

        if (x === 0) {
          eTan += term.e;
        } else if (x < 1e-7) {
          // Exact Taylor series: epsDot * tau * (1 - exp(-x)) = eps * (1 - x/2 + x^2/6)
          sigma += term.e * eps * (1 - 0.5 * x + (x * x) / 6);
          eTan += term.e * (1 - x + 0.5 * x * x);
        } else if (x < 50) {
          const oneMinusExp = -Math.expm1(-x);
          sigma += term.e * epsDot * tau * oneMinusExp;
          eTan += term.e * Math.exp(-x);
        } else {
          // exp(-x) < 2e-22 -> relaxed completely
          sigma += term.e * epsDot * tau;
        }
      }

      strainPct[k] = pct;
      strain[k] = eps;
      timeSec[k] = t;
      stressMPa[k] = sigma;
      tangentModulusMPa[k] = eTan;
    }

    const lastIdx = count - 1;
    const maxEps = maxPct / 100;
    const sigmaEnd = stressMPa[lastIdx];
    const secantModulusEnd = maxEps > 0 ? sigmaEnd / maxEps : eEq;

    return {
      strainRatePerSec: epsDot,
      maxStrainPct: maxPct,
      totalTimeSec: maxEps / epsDot,
      strainPct,
      strain,
      timeSec,
      stressMPa,
      tangentModulusMPa,
      sigmaEndMPa: sigmaEnd,
      secantModulusEndMPa: secantModulusEnd,
      tangentModulusEndMPa: tangentModulusMPa[lastIdx]
    };
  }

  /**
   * Compute Arrhenius regression ln(f) vs. 1000 / T_g,K from multi-frequency tan(delta) peaks.
   * Since ln(f) = const - (Ea_kJ/mol / R) * (1000 / T_g,K), the OLS slope m directly yields:
   *   Ea_fit [kJ/mol] = -m * R_GAS
   */
  function computeArrheniusRegression(tempSweeps, targetEaKjMol, tgMax1HzC) {
    const points = (tempSweeps || []).map((sw) => {
      const tgC = sw.tgPeakC;
      const tgK = tgC + KELVIN_OFFSET;
      return {
        freq: sw.freq,
        lnFreq: Math.log(sw.freq),
        tgPeakC: tgC,
        tgPeakK: tgK,
        invT1000: 1000 / tgK,
        tanDeltaPeak: sw.tanDeltaPeak,
        isBoundaryClipped: Boolean(sw.isBoundaryClipped)
      };
    });

    const anyClipped = points.some((p) => p.isBoundaryClipped);
    if (points.length < 2) {
      return {
        valid: false,
        reason: 'min2',
        points,
        anyClipped,
        targetEaKjMol: Number(targetEaKjMol) || 0,
        eaFitKjMol: NaN,
        relErrorPct: NaN,
        slope: NaN,
        intercept: NaN,
        r2: NaN,
        fitLine: null,
        theoryLine: null
      };
    }

    const n = points.length;
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < n; i++) {
      sumX += points[i].invT1000;
      sumY += points[i].lnFreq;
    }
    const meanX = sumX / n;
    const meanY = sumY / n;

    let ssXX = 0;
    let ssXY = 0;
    let ssYY = 0;
    for (let i = 0; i < n; i++) {
      const dx = points[i].invT1000 - meanX;
      const dy = points[i].lnFreq - meanY;
      ssXX += dx * dx;
      ssXY += dx * dy;
      ssYY += dy * dy;
    }

    if (ssXX < 1e-14) {
      return {
        valid: false,
        reason: 'degenerate',
        points,
        anyClipped,
        targetEaKjMol: Number(targetEaKjMol) || 0,
        eaFitKjMol: NaN,
        relErrorPct: NaN,
        slope: NaN,
        intercept: NaN,
        r2: NaN,
        fitLine: null,
        theoryLine: null
      };
    }

    const slope = ssXY / ssXX;
    const intercept = meanY - slope * meanX;
    const eaFitKjMol = -slope * R_GAS;

    let ssRes = 0;
    for (let i = 0; i < n; i++) {
      const pred = slope * points[i].invT1000 + intercept;
      const err = points[i].lnFreq - pred;
      ssRes += err * err;
    }
    const r2 = ssYY > 1e-14 ? Math.max(0, Math.min(1, 1 - ssRes / ssYY)) : 1;
    const targetEa = Number(targetEaKjMol) || 0;
    const relErrorPct = targetEa > 0 ? ((eaFitKjMol - targetEa) / targetEa) * 100 : 0;

    let xMin = Infinity;
    let xMax = -Infinity;
    for (let i = 0; i < n; i++) {
      if (points[i].invT1000 < xMin) xMin = points[i].invT1000;
      if (points[i].invT1000 > xMax) xMax = points[i].invT1000;
    }
    const span = Math.max(xMax - xMin, 0.02);
    const pad = 0.08 * span;
    const xLine = [xMin - pad, xMax + pad];
    const fitLine = {
      x: xLine,
      y: xLine.map((x) => slope * x + intercept)
    };

    const refTgK = (isFinite(Number(tgMax1HzC)) ? Number(tgMax1HzC) : points[0].tgPeakC) + KELVIN_OFFSET;
    const refX = 1000 / refTgK;
    const theorySlope = -targetEa / R_GAS;
    const theoryIntercept = -theorySlope * refX; // ln(1 Hz) = 0 at tgMax1HzC
    const theoryLine = {
      x: xLine,
      y: xLine.map((x) => theorySlope * x + theoryIntercept)
    };

    return {
      valid: true,
      reason: null,
      points,
      anyClipped,
      targetEaKjMol: targetEa,
      eaFitKjMol,
      relErrorPct,
      slope,
      intercept,
      r2,
      fitLine,
      theoryLine
    };
  }

  /**
   * Deterministic Mulberry32 PRNG + Box-Muller Gaussian for reproducible synthetic noise.
   */
  function createGaussianRng(seed) {
    let state = seed >>> 0;
    const rand = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return () => {
      const u1 = Math.max(1e-12, rand());
      const u2 = rand();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };
  }

  /**
   * End-to-end simulation generating all 3 plots' datasets and the Prony table.
   */
  function generateDMTA(config) {
    const tStart = Number(config.tStart);
    const eStart = Number(config.eStart);
    const tEnd = Number(config.tEnd);
    const eEnd = Number(config.eEnd);
    const tgMax = Number(config.tgMax);
    const tgWidth = Number(config.tgWidth);
    const ea = Number(config.ea);
    const tRef = Number(config.tRef);
    const beta = Number(config.beta);
    const secondaryStrength = config.secondaryStrength === undefined ? 1.0 : Number(config.secondaryStrength);
    const nProny = Math.max(8, Math.min(45, Math.round(Number(config.nProny) || 24)));
    const maxLog10Tau = isFinite(Number(config.maxLog10Tau)) ? Number(config.maxLog10Tau) : 10;
    const nPoints = Math.max(60, Math.min(600, Math.round(Number(config.nPoints) || 200)));
    const noisePct = Math.max(0, Math.min(10, Number(config.noisePct) || 0));
    const noiseSeed = Number(config.noiseSeed) || 42;
    const frequencies = (config.frequencies || [1]).slice().sort((a, b) => a - b);

    // 1. Calibrate 3-mode causal model
    const model = calibrateHNModel({
      tStart,
      eStart,
      tEnd,
      eEnd,
      tgMax,
      tgWidth,
      ea,
      tRef,
      beta,
      secondaryStrength
    });

    // 2. Generate Figure 1: Temperature Sweep for all selected frequencies
    const temperatures = new Array(nPoints);
    for (let i = 0; i < nPoints; i++) {
      temperatures[i] = tStart + (i / (nPoints - 1)) * (tEnd - tStart);
    }

    const noiseSigma = noisePct / 100;
    const tempSweeps = frequencies.map((freq, fIdx) => {
      const gauss = createGaussianRng(noiseSeed + fIdx * 9973);
      const ln2PiF = Math.log(2 * Math.PI * freq);
      const ePrime = new Array(nPoints);
      const eDoublePrime = new Array(nPoints);
      const tanDelta = new Array(nPoints);
      const log10FreqRed = new Array(nPoints);
      const freqRed = new Array(nPoints);

      for (let i = 0; i < nPoints; i++) {
        const T = temperatures[i];
        const lnAt = lnShiftFactor(T, tRef, ea);
        const u = ln2PiF + lnAt + model.lnTau0;
        const val = evalModelByU(u, model);

        let ep = val.ePrime;
        let epp = val.eDoublePrime;
        if (noiseSigma > 0) {
          ep = Math.max(1e-3, ep * (1 + gauss() * noiseSigma));
          epp = Math.max(1e-5, epp * (1 + gauss() * noiseSigma * 1.4));
        }
        ePrime[i] = ep;
        eDoublePrime[i] = epp;
        tanDelta[i] = epp / ep;

        const l10f = (Math.log(freq) + lnAt) / Math.LN10;
        log10FreqRed[i] = l10f;
        freqRed[i] = Math.pow(10, Math.max(-300, Math.min(300, l10f)));
      }

      let maxTd = -1;
      let maxIdx = 0;
      for (let i = 0; i < nPoints; i++) {
        if (tanDelta[i] > maxTd) {
          maxTd = tanDelta[i];
          maxIdx = i;
        }
      }

      let peakT = temperatures[maxIdx];
      let peakTd = maxTd;
      const isBoundaryClipped = maxIdx === 0 || maxIdx === nPoints - 1;

      // Sub-grid 3-point parabolic vertex interpolation for noiseless sweeps
      // eliminates temperature-grid quantization bias in the Arrhenius regression.
      // When synthetic measurement noise is active, keep the raw measured peak so
      // realistic scatter is visible in the Arrhenius plot.
      if (noiseSigma === 0 && !isBoundaryClipped) {
        const y0 = tanDelta[maxIdx - 1];
        const y1 = tanDelta[maxIdx];
        const y2 = tanDelta[maxIdx + 1];
        const denom = y0 - 2 * y1 + y2;
        if (denom < -1e-12) {
          const delta = Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / denom));
          const dT = temperatures[maxIdx + 1] - temperatures[maxIdx];
          peakT = temperatures[maxIdx] + delta * dT;
          peakTd = y1 - 0.25 * (y0 - y2) * delta;
        }
      }

      return {
        freq,
        temperatures,
        ePrime,
        eDoublePrime,
        tanDelta,
        log10FreqRed,
        freqRed,
        tgPeakC: peakT,
        tanDeltaPeak: peakTd,
        isBoundaryClipped
      };
    });

    // 2b. Arrhenius regression of ln(f) vs. 1000 / T_g,K across active frequencies
    const arrheniusFit = computeArrheniusRegression(tempSweeps, ea, tgMax);

    // 3. Master Curve shifted frequency span across active frequencies & temperature range
    const fMin = frequencies[0];
    const fMax = frequencies[frequencies.length - 1];
    const log10FreqMin = (Math.log(fMin) + lnShiftFactor(tEnd, tRef, ea)) / Math.LN10;
    const log10FreqMax = (Math.log(fMax) + lnShiftFactor(tStart, tRef, ea)) / Math.LN10;

    // 4. Fit Prony Series (N terms, covering full Ea-shifted window + long times up to 10^maxLog10Tau s)
    const prony = fitPronySeries(model, nProny, log10FreqMin, log10FreqMax, maxLog10Tau);

    const log10FreqPlotMin = Math.min(log10FreqMin, -(prony.log10TauMax + Math.log10(2 * Math.PI)) - 0.3);
    const log10FreqPlotMax = log10FreqMax;

    // 5. Generate Figure 2: Frequency-Domain Master Curve (Causal 3-mode + Prony comparison)
    const nMaster = 400;
    const masterFreq = {
      freqRed: new Array(nMaster),
      log10FreqRed: new Array(nMaster),
      ePrime: new Array(nMaster),
      eDoublePrime: new Array(nMaster),
      tanDelta: new Array(nMaster),
      pronyEPrime: new Array(nMaster),
      pronyEDoublePrime: new Array(nMaster),
      pronyTanDelta: new Array(nMaster)
    };

    for (let i = 0; i < nMaster; i++) {
      const lf = log10FreqPlotMin + (i / (nMaster - 1)) * (log10FreqPlotMax - log10FreqPlotMin);
      const lw = lf + Math.log10(2 * Math.PI);
      const u = lw * Math.LN10 + model.lnTau0;
      const target = evalModelByU(u, model);
      const pr = evalPronyFrequencyByLog10W(lw, prony.eEq, prony.terms);

      masterFreq.log10FreqRed[i] = lf;
      masterFreq.freqRed[i] = Math.pow(10, Math.max(-300, Math.min(300, lf)));
      masterFreq.ePrime[i] = target.ePrime;
      masterFreq.eDoublePrime[i] = target.eDoublePrime;
      masterFreq.tanDelta[i] = target.tanDelta;
      masterFreq.pronyEPrime[i] = pr.ePrime;
      masterFreq.pronyEDoublePrime[i] = pr.eDoublePrime;
      masterFreq.pronyTanDelta[i] = pr.tanDelta;
    }

    // 6. Generate Figure 3: Time-Domain Master Curve E(t) from Prony Series
    // Covers exact reciprocal shifted time window of Figure 1 AND extended long-time Prony domain
    const log10TimeMin = -(log10FreqPlotMax + Math.log10(2 * Math.PI));
    const log10TimeMax = Math.max(-(log10FreqMin + Math.log10(2 * Math.PI)), prony.log10TauMax + 0.5);

    const masterTime = {
      timeRed: new Array(nMaster),
      log10TimeRed: new Array(nMaster),
      eRelax: new Array(nMaster)
    };

    for (let i = 0; i < nMaster; i++) {
      const lt = log10TimeMin + (i / (nMaster - 1)) * (log10TimeMax - log10TimeMin);
      masterTime.log10TimeRed[i] = lt;
      masterTime.timeRed[i] = Math.pow(10, Math.max(-300, Math.min(300, lt)));
      masterTime.eRelax[i] = evalPronyTimeByLog10T(lt, prony.eEq, prony.terms);
    }

    return {
      model,
      prony,
      arrheniusFit,
      temperatures,
      tempSweeps,
      masterFreq,
      masterTime,
      bounds: {
        log10FreqMin: log10FreqPlotMin,
        log10FreqMax: log10FreqPlotMax,
        log10TimeMin,
        log10TimeMax
      }
    };
  }

  global.DMTAMath = {
    R_GAS,
    lnShiftFactor,
    hnDimensionless,
    evalModelByU,
    evalHNByU,
    calibrateHNModel,
    fitPronySeries,
    evalPronyFrequencyByLog10W,
    evalPronyTimeByLog10T,
    evalPronyStressStrain,
    computeArrheniusRegression,
    generateDMTA
  };
})(window);
