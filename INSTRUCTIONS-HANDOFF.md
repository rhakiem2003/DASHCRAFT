# DASHCRAFT — Development Handoff & Agent Instructions (Updated 2026-11-22)

## 1. Project Overview

**Project:** DASHCRAFT  
**Repository:** https://github.com/rhaki2003/DASHCRAFT  
**Current branch:** `fix/dashcraft-ai-performance-reliability`  
**Development environment:** Windows + Qoder  
**Frontend preview:** `http://127.0.0.1:5179/`

### Active integrated worktree (USE THIS)
```text
C:\Users\rhaki\Documents\Qoder\2026-11-16\f3d9b9da\DASHCRAFT-PREVIEW-INTEGRATED
```

### Original worktree — PROTECTED
```text
C:\Users\rhaki\Documents\Qoder\2026-11-16\f3d9b9da\DASHCRAFT
```

---

## 2. Critical Instructions for the Next Agent

1. **Work Context**: Always use the `DASHCRAFT-PREVIEW-INTEGRATED` directory.
2. **Preservation**: Do not overwrite the `DASHCRAFT` original worktree.
3. **No Mocks**: Prioritize real OOXML/Excel generation over UI placeholders.
4. **Evidence-First**: Validate changes with `tsc` or targeted tests before reporting completion.

---

## 3. Completed Development Work (Highlights)

### A. Dashboard Builder and UI
Redesigned UI with Bento layout, manual chart-building, and AI-assisted recommendations. Theme editor and navigation are functional.

### B. Professional Data Preparation
Strict data cleaning workflow (Median, Mean, Mode) with explicit confirmation for missing values and duplicates.
- File: `src/services/data-prep.service.ts`

### C. Excel VBA Export
Dynamic VBA generation for charts and KPIs based on dashboard layout.
- File: `src/services/excel-vba-export.service.ts`

### D. Native Excel PivotTable Export (NEW - Nov 22)
Upgrade from static summary tables to real Excel PivotTable objects linked to the 'Data' worksheet.
- **Mechanism**: Manual OOXML injection via `ZipEntry` manipulation.
- **Mapping**: Aggregations (Sum, Avg, Min, Max, Count) mapped to Excel Pivot fields.
- **Files**: 
  - `src/services/excel/xml-templates.ts` (XML Generators)
  - `src/services/excel-export.service.ts` (Integrated injection logic)

### E. Editable PowerPoint Export
16:9 widescreen PPTX with editable native charts and DASHCRAFT theme.
- File: `src/services/insight-pptx-export.service.ts`

### G. Synchronized Bento Layout Recommendations (FIXED - Nov 22)
1. **1:1 Preview & Canvas Layout Synchronization**:
   - Fixed structural mismatch between the mini SVG previews in `DashboardRecommendationsDialog.tsx` and the rendered canvas output in `bento.service.ts`.
   - Updated `presetSpanFor` so `kpi-fokus` explicitly allocates Chart 0 to 8 columns and Chart 1 to 4 columns.
   - Files: `src/services/bento.service.ts`, `src/features/import/components/DashboardRecommendationsDialog.tsx`
2. **Default Bento Layout Mode Initialization**:
   - Ensured `createDashboardFromDataset` initializes `layout: { mode: 'bento', preset: 'default' }` and `DashboardBuilderPage` defaults to `'bento'` layout mode, guaranteeing selected manual layouts load in Bento grid mode rather than unstyled Freeform coordinates.
   - Files: `src/state/dashboard-widgets.ts`, `src/features/dashboard/pages/DashboardBuilderPage.tsx`

---

## 4. Latest Verification Status

| Check | Result (2026-11-22) |
|---|---|
| `npx tsc --noEmit` | Passed (No errors in integrated files) |
| XML Template Integration | Verified (Injected into Zip structure) |
| File Sync | `xml-templates.ts` moved to INTEGRATED worktree |
| Dependencies | `npm ci` complete; 473 packages added |

---

## 5. Preview Environment
Run:
```powershell
npm run dev -- --host 127.0.0.1 --port 5179 --strictPort
```

---

## 6. Git and Change Management
Current branch: `fix/dashcraft-ai-performance-reliability`

**New/Modified Files in INTEGRATED:**
- `src/services/excel/xml-templates.ts` (New)
- `src/services/excel-export.service.ts` (Modified: Pivot injection)
- `src/services/zip-store.service.ts` (Dependency for Zip handling)

---

## 7. Reporting Progress
The user (Arif/PT Titipan Express Utama) expects **claims backed by inspecting output**. Always check the generated file structure (XML tags) before claiming a feature works.

## 8. Integration Recovery & Verification (2026-11-22)

### Recovery changes made
- Resolved TypeScript integration errors caused by expanding `DashboardWidget` to include `textbox` and `container` kinds.
- Aligned Bento/Freeform delete and update callback types with the complete widget union and repaired the textbox/container editor wiring.
- Added kind-specific handling in the AI dashboard summary instead of assuming every non-KPI widget is a chart.
- Hardened Excel VBA, Excel chart, and Power BI export paths so only supported KPI/chart configurations reach chart-specific logic. Textbox/container items are skipped by VBA export with a warning rather than being treated as charts.
- Extended Widget JSON editing to support textbox content/font/alignment and container label/border/background fields. Added tests for both widget types.
- Removed unused imports/locals and corrected a few integration type mismatches.

### Verification results
- `npm run build`: **PASSED** — TypeScript project build and Vite production build completed.
- `npm test`: **PASSED** — 37 test files passed, 1 skipped; 415 tests passed, 1 skipped (416 total) on the full-suite run.
- Follow-up `npm test -- tests/widget-code.test.ts`: **PASSED** — 10/10 tests, including new textbox and container JSON-edit tests.
- `npm run lint`: **exit 0**, 24 warnings and 0 errors. Warnings remain in existing React hook/ref patterns, component export conventions, and intentional VBA control-character regexes; do not describe lint as warning-free.
- `git diff --check`: **PASSED** — no trailing-whitespace errors. Git still prints advisory LF-to-CRLF notices for some modified files.
- Preview server started from the integrated worktree at `http://127.0.0.1:5179/`; direct HTTP check returned **200**.

### Remaining QA / limits
- The preview endpoint responds, but full interactive browser QA and screenshot review have **not** been completed in this recovery pass.
- Native Excel and PowerPoint desktop opening/visual checks have **not** been completed. Unit tests validate generated package structure, not every rendering detail in Microsoft Office.
- Full test suite was run before the two additional widget-code test cases were added; those two cases were then verified in the focused widget-code test run.
- Do not commit or push unless the user explicitly asks. Preserve all current user modifications and keep the original `DASHCRAFT` worktree untouched.
- Continue only in `DASHCRAFT-PREVIEW-INTEGRATED`.
