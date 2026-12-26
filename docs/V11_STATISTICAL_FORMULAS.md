# SpeedTwin V11 — Statistical Evaluation Formulas, Assumptions & Edge-Case Rules

**Implementation:** `server/src/services/v11/statisticalEvaluationService.js` (`speedtwin-v11-stats-1.0.0`)  
**Unit Verification:** `tests/unit/v11StatisticalAndMethodology.test.js`

---

## 1. Fundamental Null-Safety Rule
Whenever a mathematical denominator is zero, sample size is insufficient, observed variance is zero, or measurement units are incompatible, SpeedTwin V11 **MUST return `null` together with an explicit machine-readable reason code** (`reasons.<metric>`). Undefined metrics are **never** silently replaced with `0`.

---

## 2. Descriptive & Uncertainty Statistics

For valid finite observations $x_1, \dots, x_n$:

- **Sample Mean:** $\bar{x} = \frac{1}{n} \sum_{i=1}^n x_i$
- **Unbiased Sample Variance ($n \ge 2$):** $s^2 = \frac{1}{n-1} \sum_{i=1}^n (x_i - \bar{x})^2$ (`null` if $n < 2$)
- **Sample Standard Deviation ($n \ge 2$):** $s = \sqrt{s^2}$
- **Quantiles & IQR:** Linearly interpolated empirical quantiles $Q_{0.10}, Q_{0.15}, Q_{0.25}, Q_{0.50}, Q_{0.75}, Q_{0.85}, Q_{0.90}, Q_{0.95}$ and $\text{IQR} = Q_{0.75} - Q_{0.25}$.
- **Student-$t$ 95% Confidence Interval ($n \ge 2$):**
  $$\bar{x} \pm t_{0.975,\, n-1} \cdot \frac{s}{\sqrt{n}}$$
  *(Assumes approximately independent observations; when observations are clustered by journey or segment, prefer the cluster bootstrap interval below.)*
- **Deterministic Seeded Percentile Bootstrap 95% CI:**
  - Resamples $B = 500$ deterministic draws using `seedrandom(seed)`.
  - **Cluster / Grouped Bootstrap:** When `groupIds` (e.g., `journeyId`) are supplied, resampling occurs with replacement at the **cluster level** (requires $\ge 2$ distinct clusters) to preserve intra-journey correlation and avoid artificially narrow CIs.

---

## 3. Regression Metrics

For valid paired observations $(\hat{y}_i, y_i)_{i=1}^n$ in verified identical measurement units:

- **Mean Absolute Error:** $\text{MAE} = \frac{1}{n} \sum_{i=1}^n |\hat{y}_i - y_i|$
- **Mean Squared Error:** $\text{MSE} = \frac{1}{n} \sum_{i=1}^n (\hat{y}_i - y_i)^2$
- **Root Mean Square Error:** $\text{RMSE} = \sqrt{\text{MSE}}$
- **Median Absolute Error:** $\text{MedAE} = \text{median}(|\hat{y}_i - y_i|)$
- **Mean Signed Error (Bias):** $\text{Bias} = \frac{1}{n} \sum_{i=1}^n (\hat{y}_i - y_i)$ *(positive = model over-predicts)*
- **90th & 95th Percentile Absolute Error:** $Q_{0.90}(|\hat{y}_i - y_i|)$ and $Q_{0.95}(|\hat{y}_i - y_i|)$
- **Coefficient of Determination ($R^2$):**
  $$R^2 = 1 - \frac{\sum_{i=1}^n (\hat{y}_i - y_i)^2}{\sum_{i=1}^n (y_i - \bar{y})^2}$$
  Returns `null` (`ZERO_OBSERVED_VARIANCE_UNDEFINED_R2`) if $\sum(y_i - \bar{y})^2 \le 10^{-12}$, or `null` (`INSUFFICIENT_OBSERVATIONS_LT_2`) if $n < 2$.

---

## 4. Binary & Multiclass Classification Metrics

Given confusion counts $TP, TN, FP, FN$:
- **Precision:** $\frac{TP}{TP + FP}$ (`null` if $TP + FP = 0$)
- **Recall (Sensitivity):** $\frac{TP}{TP + FN}$ (`null` if $TP + FN = 0$)
- **Specificity:** $\frac{TN}{TN + FP}$ (`null` if $TN + FP = 0$)
- **F1-Score:** $\frac{2 \cdot \text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}$ (`null` if denominator is $0$)
- **False Positive Rate (FPR):** $\frac{FP}{FP + TN}$
- **False Negative Rate (FNR):** $\frac{FN}{FN + TP}$
- **Balanced Accuracy:** $\frac{\text{Recall} + \text{Specificity}}{2}$ (binary) or macro-averaged per-class Recall (multiclass)
- **Macro & Support-Weighted Averages:** Computed strictly across classes with non-zero support and defined per-class metrics.

---

## 5. Probability Calibration Metrics

Strictly restricted to genuine probabilities $p_i \in [0, 1]$ and binary outcomes $y_i \in \{0, 1\}$:
- **Brier Score:** $\text{BS} = \frac{1}{n} \sum_{i=1}^n (p_i - y_i)^2$
- **Expected Calibration Error (ECE across $B=10$ uniform bins):**
  $$\text{ECE} = \sum_{b=1}^{B} \frac{|I_b|}{n} \left| \bar{p}_b - \bar{y}_b \right|$$
- **Reliability Diagram:** Returns per-bin count, mean predicted probability, observed positive frequency, and absolute calibration gap.

---

## 6. Computer Vision, OCR & Quasi-Experimental Intervention Metrics

- **OCR Character Error Rate (CER):** $\text{CER} = \frac{\text{Levenshtein}(r, h)}{|r|}$ (`null` if reference string $r$ is empty).
- **2D Bounding-Box IoU:** $\text{IoU}(A, B) = \frac{\text{Area}(A \cap B)}{\text{Area}(A \cup B)}$ for boxes $(x, y, w, h)$ with $w, h > 0$.
- **Detection Average Precision ($\text{AP}@\text{IoU}=0.50$):** All-point interpolated monotone Precision-Recall envelope (PASCAL VOC 2010+ convention). Strictly returns `null` (`NO_GROUND_TRUTH_BOUNDING_BOXES`) unless true ground-truth bounding boxes exist.
- **Before-and-After Difference-in-Differences (DiD):**
  $$\widehat{\text{DiD}} = (\bar{Y}_{T, \text{after}} - \bar{Y}_{T, \text{before}}) - (\bar{Y}_{C, \text{after}} - \bar{Y}_{C, \text{before}})$$
  with Welch standard error $\text{SE} = \sqrt{\frac{s_{T,0}^2}{n_{T,0}} + \frac{s_{T,1}^2}{n_{T,1}} + \frac{s_{C,0}^2}{n_{C,0}} + \frac{s_{C,1}^2}{n_{C,1}}}$ and deterministic 500-resample bootstrap 95% CI. Falls back cleanly to `SIMPLE_BEFORE_AFTER_ONLY_NO_CONTROL_SITE` (returning `didEstimate: null`) when no comparable untreated control site exists.
- **Stopping Sight Distance (IRC:73 / AASHTO Green Book 2018):**
  $$\text{SSD} = 0.278 \cdot V \cdot t + \frac{V^2}{254 \cdot (f \pm G)}$$
  where $V$ is speed in km/h, $t$ is perception-reaction time ($2.5\text{ s}$ daytime baseline), $f$ is longitudinal friction coefficient ($0.35$ dry / $0.25$ wet), and $G$ is verified longitudinal grade in decimal (`m/m`).
