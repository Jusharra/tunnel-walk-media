## Storyboard reference revalidation (added)

Visual-approval RPC now verifies original reference image assets and current canonical design versions **inside the same database transaction** as storyboard approval. Character canon edits or replacement of a character's approved design automatically mark dependent storyboard shots `stale`; no image is deleted, no new provider request is triggered, and regeneration requires a fresh approved storyboard version. Scene presence detection avoids treating a text message mentioning Grandma as an on-screen character.
