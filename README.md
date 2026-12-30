<div align="center">

# Patchwork

**A coding agent that has to prove its fix with a test before you see it.**

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![Ollama](https://img.shields.io/badge/Ollama-000000?style=flat-square&logo=ollama&logoColor=white)

<img src="docs/screenshot.jpg" width="860" alt="Patchwork">

</div>

A coding agent that runs entirely on your own Mac and has to prove its fix before you see it.

Describe a bug or a small feature. Patchwork copies the project, writes a test that shows the problem, changes the code, then runs both versions. You get the diff and the evidence. Your project does not change until you press **Apply**, and **Undo** puts it back.

## Quick start
```bash
git clone https://github.com/jkernel2711/patchwork.git
cd patchwork
node server/index.js
```
Open http://127.0.0.1:7705, click a demo project, then **Start job**. Have Ollama running first.

On a Mac you can double-click **`OPEN.command`** instead.

It needs macOS, Node.js 22 or newer, and an Ollama model that supports tools. There is nothing to install with npm. `nomic-embed-text` is optional and improves code search.

## Why it is different
Coding assistants often say "fixed" when the code is not. Here the model does not get to decide. The harness runs these checks itself:

| Run | Must |
|---|---|
| Original code + new tests | **fail**, so the test really catches the problem |
| Fixed code + all tests | **pass**, so the change really works |
| Fixed code + original tests | **pass**, if any existing test was edited |

If a check does not hold, the work goes back to the model with the reason. If it still cannot prove a fix, Patchwork says so.

## Results
Measured on 29 December 2026 on an Apple M5 Pro with 24 GB of memory. One run per task, with the 12 small projects in `bench/`. Answers are scored with hidden tests that the model never sees.

| Model | One reply, no tools | With Patchwork | Correct when it said "Proven" | Typical time |
|---|---|---|---|---|
| `gemma4:26b-nvfp4` | 10 of 12 | **11 of 12** | 11 of 12 | 19 seconds |

What this does and does not show:
- One extra task out of 12 is within luck. These tasks are small enough that Gemma often gets them right first time, so they do not show that the agent loop fixes more bugs. Harder tasks are needed for that.
- What Patchwork adds here is evidence. Every fix comes with a test that fails before and passes after.
- Its one miss was also marked "Proven". In `shared-basket` the model's own test did not cover changing an item inside the returned list. Proof is only as good as the test.
- Two hidden tests checked things that the requests did not ask for. They were removed after the first run, and all saved answers were scored again.

## How it works
```
request -> copy the project -> run its tests -> find relevant code
        -> agent loop: search, read, edit, run  <---- sent back with the reason
        -> finish -> proof checks ----- not proven ----------^
                         |
                       proven -> you review -> Apply / Undo
```

| File | Job |
|---|---|
| `server/agent.js` | The loop, its tools and limits, and fitting long jobs into the context |
| `server/proof.js` | Runs the checks and decides the verdict |
| `server/sandbox.js` | Runs project code with no network and no access to your files |
| `server/search.js` | Keyword (BM25) and embedding search, merged by rank |
| `server/workspace.js` | Copies, change detection, all-or-nothing apply and undo |
| `server/index.js` | Local web server, job queue and live updates |
| `bench/` | 12 tasks with hidden tests and known solutions |

## Checks
- `npm test` tests Patchwork, including attempts to escape the sandbox. It also confirms that each benchmark task is fair.
- `npm run bench` runs Gemma on every task. `node bench/rescore.js` scores the saved answers again without a model. Add `-- --model NAME --only durations,event-bus` to narrow it.

## Limits
- JavaScript and Python projects, one job at a time, on macOS.
- "Proven" means the tests show it. A weak test can still miss part of the request, so read the diff.
- Tests that need a network or a local server cannot run, because the sandbox blocks all connections.
- There is a time limit on every command, but no memory limit.
- `.env` files and keys are never copied, so tests that need them will fail.
