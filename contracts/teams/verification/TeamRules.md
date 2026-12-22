# Verification team

## Outputs
| Output | Made by | Good when |
|---|---|---|
| TST | test-master | it has a level, inputs and expected results |

## Authority
| Action | Who |
|---|---|
| propose:TST | test-master |
| sign:approve | test-master |

## Coordination
The leader assigns test design and the approve signature. On a review the brief omits the diff: the signer knows What, Why, Criteria and the result.

## Dependencies
None. Work waits only where an issue says "blocked by".

## Teamwork
test-master designs tests and signs approve, except when Verification did the work. Then Quality signs approve. test-master MUST NOT mark a test passed.

## Rules

### TEAM-verification-01 Test levels mirror the V
Every TST MUST record `level`: `unit`, `integration`, `system` or `acceptance`. An honestly empty level MUST be written as `empty_test_levels` with a reason. A TST with no `level` MUST be refused.
