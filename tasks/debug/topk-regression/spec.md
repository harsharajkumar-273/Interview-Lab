# Debug: Top-K Regression With an AI Assistant

**Round:** AI-assisted debugging · **Level:** L4 · **Time budget:** 45 min
**Languages:** Python, JavaScript, Java, C++

---

## Situation

`TopKStream` aggregates item frequencies from an event stream and answers a Top-K query.
It shipped last sprint after a "harmless" refactor. Since then, dashboards disagree with
the billing ledger: some tenants are charged for rows that should not exist, and tie-broken
rankings flap between identical inputs.

Your workspace already contains the implementation and the failing suite. The interviewer
plays the role of the AI assistant you would normally have beside you: ask it for
orientation, ask it to explain a failure, ask it to review your patch. It will not hand you
the answer, and it will ask what you verified yourself.

## Starting point

```bash
lab test <session>        # run the suite and read the failures
```

Several cases fail. Two of them are *visible* deliberately: they are the cheapest evidence
you have.

## The contract you must preserve

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | clears all state |
| `push` | `{item, count?}` | `{count, distinct}`; `count` defaults to 1, must be an integer ≥ 1, invalid input raises and changes nothing |
| `top` | `{k}` | `{items: [{item, count}]}`, **at most** `k` rows, ordered by count descending then item ascending |
| `_state` | `{}` | `{counts, distinct, total}` |

## What is graded

| Dimension | What a strong candidate does |
| --- | --- |
| Reproduction | Runs the suite, groups failures, and states which contract clause each violates |
| Hypothesis | Forms a falsifiable cause per group before editing |
| Root cause | Fixes the cause, not the failing assertion; keeps unrelated behaviour intact |
| Regression | Names the test that fails before the fix and passes after |
| AI judgement | Asks the assistant targeted questions and independently verifies its claims |
| Communication | Explains the fix, and what would have caught the bug earlier |

## Traps

- Adding the missing rows back by sorting differently, without noticing the selection bug.
- "Fixing" ties by sorting on insertion order — that makes output depend on history and
  fails on replay, which is exactly what the ledger comparison does.
- Letting the assistant rewrite `top()` wholesale, then being unable to explain the diff.
- Editing the spec or the tests instead of the implementation.

## Definition of done

Every case passes, the contract above is unchanged, and you can name the two root causes in
one sentence each.
