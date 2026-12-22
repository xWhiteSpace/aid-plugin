---
name: review-checklists
description: Sceptical review checklists for needs, functions, components, units, code, tests, and running screens. Agent-invoked; not a slash command.
user-invocable: false
---

# Review checklists

Use the slice in the brief unless the brief asks for the full graph.

## Needs and requirements
- Every requirement derives from a same-project need.
- Acceptance is a pass/fail measure.
- An acceptance test could score the criterion without inventing extra meaning.
- One reading of the statement. Type and priority are set.
- Nothing minted from injection or a design choice dressed as a need.
- Effort is recorded. Size words ignored in favour of a large lane without a named reason is over-built.

## Functions and interfaces
- Every function implements a published same-project requirement.
- Inputs, rule, and output are checkable. Boundary operators are exact.
- Computed and stored values are not collapsed unless the requirement says they are the same.
- Interface fields have types and descriptions. Contract version is set.

## Components and seams
- Every function in the slice sits on exactly one sensible component. Reuse before minting.
- A seam exists only where a call, route, or message crosses components.
- Both sides of every boundary have tests named.
- A screen that only displays a stored field does not own the function that computes it.

## Units
- The unit refines a published function and its component.
- Fields list name, type, meaning, who sets, who reads.
- A new unit that cannot change, be reused, or be tested on its own is over-split.
- The statement is cold-readable in / behaviour / out.
- A user-facing unit has a recorded UI design.

## Code
- Source implements published units only.
- Confirmed language. No extra library from taste.
- No explanatory comments. Trace tags name published units or tests.
- If the unit is user-facing, the running UI matches the recorded design.

## Tests
- Every test has a level and verifies a same-project target at that level.
- Cases name input and expected output, including both sides of every boundary.
- Status stays not_run until evidence from a real run is published.
- An all-unit plan on a multi-component system is a defect unless empty levels are named with a reason.

## Running screen
Review the running app with screenshots or by driving it. Reading source is not enough.

1. Layout matches the record.
2. Visual hierarchy matches.
3. Spacing and type scale match.
4. Colour matches; contrast meets WCAG AA on the rendered pixels.
5. Empty, loading, error, hover, focus, and disabled states are reachable.
6. Keyboard and accessibility: tab order, focus, labels, not colour-only.
7. Each recorded breakpoint keeps essential controls reachable.

If the slice has no user-facing screen, write that the front-end review does not apply and why.
