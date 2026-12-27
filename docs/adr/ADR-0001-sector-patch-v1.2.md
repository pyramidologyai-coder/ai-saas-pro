# ADR-0001 — SECTOR_PATCH schema v1.2 and ROLE_SPEC v1.4

**Status:** Proposed (needs Ash approval per the schema's change policy)
**Date:** 2026-12-21

## Context

AGENT-001 `sector_notes` already said that sector patches "extend
`role_boundary_keywords` … and set `minimum_formality_floor`", but the
SECTOR_PATCH schema (v1.1, `additionalProperties: false`) had no such fields.
The golden tests also require behaviour that nothing in the spec rendered
into a prompt: emergency handling (#23), privacy (#29), injection
resistance (#26/27), and the stickiness rule.

Separately, AGENT-001 v2.1.0 (AC-01…AC-15) used fields the ROLE_SPEC v1.3
schema rejected (`decision_matrix.min_confidence_tier`, `notes`,
`handoff_direction: reads_data_from`, `output_type: event`,
`destination: platform_event_bus`). So the canonical spec failed its own schema.

## Decision

All changes are **additive and optional**: every v1.1 patch is still valid.

SECTOR_PATCH v1.2 adds:

| Field | Purpose |
|---|---|
| `display_name` | Customer-facing sector label ("medical clinic") |
| `booking_config.required_fields` | Plain-language details collected before confirming |
| `emergency` | Keywords appended to the platform list; response replaces the platform response |
| `role_boundary_keywords` | AC-10 sector extension, rendered as decline-and-refer |
| `minimum_formality_floor` | AC-13 floor for adaptive communication |
| `prompt_notes` | Short sector guidance rendered verbatim |

ROLE_SPEC v1.4 adds `prompt_contract` (identity, core rules, platform
emergency defaults) and accepts the v2.1.0 AC fields.

## Consequences

- `scripts/compile.py` validates every file against these schemas and fails
  on error, so drift like the v1.3 mismatch is now caught in CI.
- On `mvp-rebuild` the live agents run from `sector_templates` in the database,
  not from these files. The patches are the design-time contract; the live
  templates are checked against the same rules by `scripts/check_templates.py`.
- `fitness` is added to the sector enum in both schemas, because that is the
  sector id the database uses (the enum only had `gym`). A `fitness` patch
  mirrors the live template.
