# /server

Server-only code that doesn't belong to a specific domain module — e.g.
shared server actions, background job entry points, and the future
scheduler/cron worker described in the roadmap.

Domain-specific server logic (importing data, evaluating rules, generating
insights) lives inside its owning module under `/modules` instead; this
folder is for cross-cutting server infrastructure.

Empty at the foundation stage — populated as those pieces are built.
