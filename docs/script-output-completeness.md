# Text production: output-completeness gate

2026-12-19 PST: The Tryout paid Claude response returned 2,200 output tokens and truncated halfway through Scene 3. It previously appeared as `needs_review` without a quality flag.

Changes:
- Prompt now starts with the HOOK and complete 4-5 scene arc; short continuity notes only *after* the story and exact terminal `END_OF_SCRIPT` marker.
- Anthropic request ceiling increased from 2,200 to 3,600 output tokens (max controlled by application setting and bounded in code). Larger generation may cost more than the previously reserved estimate, so **do not assume the $0.50 estimate is a provider cap**. Guardrails remain unchanged and no paid generation triggered by these changes.
- Parse provider `stop_reason` and validate script completeness: `end_turn`, terminal marker, opening hook, fourth scene, and ending cue. If any missing, save `result.quality_status=incomplete` and a diagnostic reason. Never call it complete on account of HTTP 200 alone.
- Existing incomplete Claude job `84005e15-156f-4ca1-94fa-a85d464ccfec` retroactively flagged in `result` with text preserved. It remains `needs_review` because the DB state enum has no `incomplete` state; the web studio now displays “Incomplete — review blocked” and a prominent warning.
- Future complete scripts are still **editorially unapproved** until reviewed, and none are copied to the canonical episode or published.
- Previous two Claude pilot attempts have consumed the existing one-time quota. Do not increase production attempt caps or trigger paid retries without explicit approval.
