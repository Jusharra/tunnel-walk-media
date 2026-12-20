# Release pipeline integration test

The following state chain was exercised inside a single rolled-back SQL transaction (no user data or published state changed):

1. Import synthetic private master asset metadata and approve it through `approve_production_artifact`.
2. Create a QA-passed release package for The Tryout version 2.
3. Request editorial release approval through `advance_episode_release`.
4. Approve through the existing `review_episode` RPC.
5. Record a valid YouTube watch URL through `advance_episode_release`.
6. Verify published state and returned YouTube video ID, then roll back all test records.

The test exposed a PostgreSQL PL/pgSQL variable/column name ambiguity (`role`) in the original release RPC. It has been corrected using a qualified table alias and `actor_role`, with a standalone migration tracked in this repo.

This test validates the **database state transitions only**. It does not verify actual FFmpeg output, Supabase signed upload using a browser session, YouTube account linkage, or remote video availability. None of those have been claimed as fully tested.
