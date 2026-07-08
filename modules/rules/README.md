# Rules module

Stores and evaluates the editable "if this, then flag that" logic that is
the foundation of this app's insights (see the project's key principle: data
and rules come first, AI explains afterward).

- `default-rules/` — built-in starter rules shipped with the app (e.g. "High
  spend no conversion", "Low CTR high impression query")
- `custom-rules/` — user-created rules, edited from the `/rules` page

## Why this shape

Separating built-in defaults from user customizations means the app can ship
sensible starting rules while keeping the door open for users to fully
override or extend them — without the two ever being confused in the UI or
database.

## Status

Foundation stage only — no rule evaluation engine yet. The rules system
(CRUD UI, database-driven storage, default rule seeding) is built in a later
stage.
