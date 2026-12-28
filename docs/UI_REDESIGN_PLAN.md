# OncoSupport UI redesign plan

## Idea

The interface borrows from the material the system reads: a lightbox, a stained slide, a typed pathology report.

- **Haematoxylin violet** is the working colour (the nuclear counterstain).
- **DAB brown** appears only where a receptor is positive, as it does on a real IHC slide.
- **Eosin pink** marks text the system has read.
- **Dashed outline** always means "missing". Nothing missing is ever drawn as normal.
- **Solid red** always means a safety rule has blocked an option.

Type: Mona Sans (variable width) for interface and headlines, Atkinson Hyperlegible Mono for report text and identifiers, because it separates 0/O and 1/l/I. Both are self-hosted, so demos work offline.

## References studied

| Reference | What we took | What we left |
|---|---|---|
| The Public Diagnosis (Awwwards) | One body-scale subject holding the first screen | 3D particle figure |
| Broth (Awwwards) | Science object as the hero, not as decoration | Saturated gradient |
| Isomorphic Labs (Pentagram) | A small system of parts reused everywhere | Abstract cubes: they say nothing about the product |
| Acellus Health (Halo Lab) | Value-first patient rows | Dark dashboard, sidebar, coloured stat cards |

## Organised by the Blackbook pipeline

The navigation follows how the system works, not a list of screens. Global: Today, Cases, Engine, Method, Settings. Inside a case, a pipeline rail shows what is done, what needs attention and what has not run:

| Chapter | Pipeline steps | Page |
|---|---|---|
| Record | Ingest, Extract, Verify | `/clinical-records` |
| Interpret | Biomarkers, Subtype, Stage | `/clinical-assessment` |
| Decide | Guidelines, Safety, Options | `/decision-support` |
| Report | Decision record, Sign-off | `/reports` |

## Pages, each with its own form

| Route | Form | Job |
|---|---|---|
| `/` | Rotating PET projection, scroll-driven worked example, live safety rule | Explain the system in one minute |
| `/dashboard` | Agenda: one line per case, grouped by what it needs next | "What do I do now?" |
| `/patients` | Comparison matrix, markers aligned in columns | Find and compare cases |
| `/patients/new` | Form beside the list of rules each answer activates | Register, and see why each field is asked |
| `/clinical-records` | The report itself, with findings marked in the text | Read, extract, verify |
| `/clinical-assessment` | Stained-nuclei fields, HER2 membranes, T x N stage grid | Interpret |
| `/decision-support` | Safety gate, then options ledger; blocked options stay visible | Decide and record why |
| `/reports` | A4 paper document | Print and sign |
| `/workspace` | Live engine console: scenario, own text or file | Show the real API output |
| `/evidence` | Rule register, test results, limits, team | Audit |
| `/settings` | Institution details; engine thresholds read-only | Configure what is configurable |

`/new-assessment` redirects to `/workspace`, and `/system-info` to `/evidence`.

## Corrections made to match the Blackbook

1. Treatment options are no longer ranked (section 4.2.10: no ranking is implemented).
2. Missing renal function and drug-interaction checks are no longer shown as "Normal" or "No inhibitors".
3. When extraction finds nothing or the API is down, the UI says so instead of inserting sample values.
4. The T x N grid highlights the patient's cell (it compared `T2` with `cT2`, so it never matched).
5. cT3 cN0 maps to IIB, not IIIA.
6. The fixed "SHA-256" string on the report is removed.
7. Bio_ClinicalBERT is described as auxiliary, with the caveat on its 99.75% figure.
8. Demo records are synthetic and no longer carry a real hospital's name.

## Backend changes needed to match the Blackbook

| Gap found | Change |
|---|---|
| ER, PR, tumour size, Ki-67, margins and node status were missed in ordinary report wording | Extraction patterns in `src/nlp/rule_extractor.py` |
| Extracted text never reached the patient profile | `src/api/service.py` |
| No AJCC stage grouping | `evaluate_stage_group` in `src/biomarkers/staging_assessor.py` |
| Neuropathy, QTc and autoimmune rules were registered but never evaluated; platelets ignored | `src/safety/medication_rules.py`, `patient_risk_assessment.py` |
| Anti-HER2 and endocrine drugs skipped safety checks while the marker was equivocal or unrecorded | `src/safety/safety_engine.py` |
| Safety findings matched options by any shared word, so an anti-HER2 finding blocked radio**therapy** | `src/treatment/treatment_reasoning.py` |

Tests for these are in `tests/methodology/test_blackbook_features.py`.

## Users and access

| Role | Can | Cannot |
|---|---|---|
| Oncologist (main user) | Everything: cases, engine, decisions, signed reports, activity log | |
| Diagnostics | Send a report with a case ID and date of birth, and get a receipt | View any patient data |

The backend enforces this on every route (`src/api/auth.py`). Sent reports wait on the oncologist's Today page (`src/api/inbox.py`), which suggests a case only when case ID and date of birth both match. Demo password: `demo-2026`, changed with `CDSS_DEMO_PASSWORD`. Set `CDSS_SECRET` to keep people signed in across backend restarts.

## Known gaps

- Demonstration accounts only: no user management, no encryption at rest, and cases live in the oncologist's browser. Not for real patient data.
- The report needs the corrections in `docs/BLACKBOOK_UPDATES.md`.

## Motion

The hero rotation, the scroll-driven example, and short state transitions. All stop under `prefers-reduced-motion`.

## Image credits

- PET frames: series 008, ACRIN-FLT-Breast. Kinahan P, et al. The Cancer Imaging Archive, 2017. doi:10.7937/K9/TCIA.2017.ol20zmxg. CC BY 3.0. Cropped, projected and recoloured.
- Unsplash photos: 1576086213369 (fluorescence micrograph), 1582719471384 (microscope), 1579154204601 (laboratory).
