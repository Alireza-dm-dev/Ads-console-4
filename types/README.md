# /types

App-wide shared TypeScript types that don't belong to one domain module
(e.g. common API response envelopes, session/user shapes once auth lands).

Domain types (Integration, Widget, Rule, Insight, Report, etc.) live next to
the module that owns them, in each module's `types.ts` — see `/modules`.
This folder is only for types shared *across* modules.

Empty at the foundation stage.
