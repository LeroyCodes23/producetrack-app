# Firebase Studio

This is a NextJS starter in Firebase Studio.

To get started, take a look at src/app/page.tsx.

## Farm Economics seasonal cache

Seasonal summaries are cached server-side by season and authorized producer for
one hour, including the current season. Next.js refreshes stale entries in the
background; data can remain stale longer if a refresh fails. Authentication and
producer authorization are checked on every request, and HTTP responses remain
private and non-cacheable.
