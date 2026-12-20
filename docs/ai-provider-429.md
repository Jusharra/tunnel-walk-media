# AI text generation: 429 diagnostic

Pilot script job 7ccf3eda-08e7-4dc2-a47b-1c0bb1ca697d failed after the OpenAI Responses endpoint returned HTTP 429. The Edge Function returned HTTP 502 and the client hid the JSON error body. The prior version did not record the provider error.code or error.type, so the specific reason cannot be inferred from that attempt. No output was persisted and no episode was altered.

HTTP 429 can indicate prepaid credit exhaustion, billing/spend restrictions, or temporary rate/token limits. The model listing endpoint indicating available does **not** guarantee paid inference access. Look at OpenAI API Billing, Usage, project limits and organization limits before authorizing another paid test.

The updated function captures a *nonsecret* provider error code for future failures and surfaces the actual backend message to the admin UI. It does not log or reveal API keys. Automated retries remain disabled. Failed jobs remain terminal and their estimated reserve remains counted conservatively until review. No automatic repurchase, key rotation, or retry is performed.
