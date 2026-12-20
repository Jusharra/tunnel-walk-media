# Manual authorization for one additional script-generation attempt

After a funded Anthropic API request succeeded but stopped halfway through Scene 3, Claude generation output was marked `quality_status=incomplete`. Output completeness checks and an expanded 3,600-token ceiling are deployed.

The existing pilot's two Claude attempts are exhausted. The owner may choose **Authorize one more Claude script attempt (estimated $0.50)** inside Production Engine; this is an explicit spending-policy action, not an API generation call. It checks owner role, an incomplete prior draft, exactly two prior attempts and unchanged original settings, before updating:
- `pilot_max_text_jobs` 2 -> 3
- `daily_estimated_usd` 1.0 -> 1.5
- `max_output_tokens` 2400 -> 3600
- `monthly_estimated_usd` remains 2.0
- `max_job_estimated_usd` remains 0.5

Afterward, owner must separately Queue and Run the new paid Claude script. The user's prior generated drafts are preserved. These estimated limits are not an Anthropic billing guarantee. No generation or spend increase happens on deployment alone.
