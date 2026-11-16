# Croissant Metadata Import Implementation Spec

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable Dashcraft to import datasets directly from MLCommons Croissant metadata files (.json) and Kaggle/remote metadata URLs, parsing JSON-LD distributions, resolving file dependencies (such as ZIP archives containing target CSVs), and hydrating the standard Dashcraft dataset import pipeline.

**Architecture:** Add a new client-side `CroissantService` to parse JSON-LD Croissant metadata, extract distribution links (including ZIP archives), download dataset files in the browser, extract CSV/XLSX files using existing Zip/SheetJS infrastructure, and map Croissant field metadata into the standard `Dataset` creation flow without needing a backend proxy.

**Tech Stack:** TypeScript, React, JSZip (or built-in zip utilities / SheetJS supporting archive extraction), Vitest, Fetch API.

**Spec:** `docs/superpowers/specs/2026-11-13-stage5-persistence-export-design.md` (and requirements from this brainstorming).

## Global Constraints

- Must run entirely client-side without a custom backend proxy.
- Direct support for CORS-enabled remote URLs and local JSON file uploads.
- Handle ZIP archives and direct CSV/XLSX downloads.
- Validate Croissant 1.0 JSON-LD structure (`@context`, `distribution`, `recordSet`, `field`).
- Fallback gracefully when CORS or network errors occur, showing clear user messages in Indonesian.
- Integrate smoothly into existing `useDatasetImport` and `HomePage` upload flows.

---
