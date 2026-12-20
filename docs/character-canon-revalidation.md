# Character canon revalidation

A character's visual appearance can drift after a profile edit. This migration makes visual approval state conditional on the current character canon **inside the database transaction**:

- `review_character_design` checks `source_canon_version` against `world_entities.canonical_version` under row lock; a concurrent canon change cannot race past approval.
- A canonical appearance update snapshots previous fields, marks the previously approved design superseded, clears `metadata.approved_character_design_id` and `approved_character_asset_id`, and sets `metadata.visual_reference_needs_revalidation=true`. The old private image and history remain archived.
- A newly approved design clears that flag and restores the reference pointer.

No canon or design changes are performed by applying this migration. See `docs/character-design-studio.md` for the overall workflow.
