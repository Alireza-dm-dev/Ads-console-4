# /utils

Small, generic helper functions with no app-specific knowledge — date
formatting, string normalization, number formatting, etc. — usable from
both server and client code.

Note: `lib/utils.ts` already holds the `cn()` class-merging helper used by
shadcn/ui components; that one stays in `lib` to match shadcn conventions.
This folder is for the helpers added as the app grows (e.g. the string
normalization used by query-comparison matching).

Empty at the foundation stage.
