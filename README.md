# AgentEval — An AI Agent Testing and Evaluation Platform

AgentEval is a development prototype for configuring AI-agent endpoints, managing workflows and test cases, executing saved test suites, and building toward deeper agent evaluation.

## Implemented so far

- Workflow CRUD backed by FastAPI and PostgreSQL.
- Test-case CRUD backed by FastAPI and PostgreSQL.
- Agent Registry with persistent create, read, update and delete operations.
- Agent endpoint probe: sends a small prompt using the saved JSON request template, applies the saved authentication settings, and verifies that the configured response path contains a value.
- Connection diagnostics for timeouts, unreachable endpoints, auth failures, rate limits, unsupported POST methods and unexpected response formats.
- Alembic migration history for the workflow/test-case schema, Agent Registry, and test-run tables.
- Test execution endpoint that runs each saved workflow test case against the selected agent.
- Persistent test-run history and per-test output, status, HTTP status, latency, and error diagnostics.
- Deterministic rule evaluator that stores a score, explanation, and individual checks with each valid response. It normalizes whitespace and matches expected output case-insensitively.
- Real Results and Evaluations pages backed by the persisted test-result and test-run records.

Cross-Test State Leakage Detection is implemented as a bounded order-permutation comparison and reports potential order sensitivity, not proof of memory leakage. Gemini LLM-as-a-Judge and semantic similarity are available on demand for saved results when `GEMINI_API_KEY` is set. The Settings page shows only values the running backend reports; it changes nothing.

## Configuration

1. Ensure PostgreSQL is running and your local database exists.
2. If you do not already have `backend/.env`, copy `backend/.env.example` to `backend/.env`.
3. Set `DATABASE_URL` to your local PostgreSQL connection string. To enable on-demand Gemini judging, set `GEMINI_API_KEY` to your key in `backend/.env`. Optionally set `GEMINI_MODEL`; the default is `gemini-3.8-flash`. Restart the backend after editing `.env`. Never put the key in frontend code or commit it.
4. If this project already has a working `backend/.env`, keep it; do not replace it with the example file.

Never commit or share `backend/.env`.

## Run the application

Start the backend in one terminal from the project root:

```bash
cd backend
source venv/bin/activate  # if the existing virtual environment is present
pip install -r requirements.txt  # only if the dependencies are not installed
uvicorn app.main:app --reload
```

Start the frontend in a second terminal:

```bash
cd frontend
npm install  # only if frontend dependencies are not installed
npm run dev
```

Open `http://localhost:5173`. The backend API documentation is at `http://localhost:8000/docs`.

## Using Test Connection

Create an agent with an HTTP/HTTPS prompt-inference endpoint. Its request template must be valid JSON and include `{{prompt}}`; configure the response path as the dot-separated path to the text in the returned JSON (for example, `response` or `choices.0.message.content`). The connection test sends a real probe prompt and may incur a small API/inference cost. A successful result means the endpoint accepted the prompt and returned a value at the configured response path; it does not guarantee the endpoint is otherwise reliable or that an evaluation score is correct.

Use endpoints you trust. The development prototype permits localhost/private-network endpoints so local agent servers can be tested. Before exposing this application to untrusted users or the public internet, add application authentication, outbound destination allowlisting/SSRF protections, and secure credential storage.


## Running a real test suite

After updating to the version with Test Runs, apply the newest database migration from the `backend` directory before starting the app:

```bash
./venv/bin/python3.14 -m alembic upgrade head
```

The migrations add `test_runs`, `test_results`, and the later nullable fields for persisted rule evaluation. It is designed to skip creation if the app's existing `create_all()` startup behavior has already created these tables. Do not drop or reset your database.

In AgentEval, open **New run**, choose a saved agent and a workflow that contains test cases, and click **Run tests**. The run opens on its own detail page. AgentEval creates a run record, sends each test case's prompt to the configured HTTP endpoint, extracts the response using that agent's response path, and persists the result. The UI polls the backend for progress and displays actual output, latency, HTTP status, and diagnostics. The run history remains in the database after refreshing the page.

The current rule evaluator checks that the response is non-empty, an expected output is configured, and the expected output appears in the actual response after case and whitespace normalization. It stores a transparent 100/0 score, a summary, and the individual check results. It is not semantic evaluation and does not use Gemini. The latest migration also adds nullable evaluation fields, so historical results created before this evaluator may show as not yet evaluated until rerun. A local echo/demo endpoint is useful for testing the pipeline, but it is not a real AI model. Execution is handled by FastAPI's in-process background tasks, suitable for this single-server prototype rather than a durable multi-worker production queue.

## Backend tests

The backend tests use an isolated in-memory SQLite database and mock outbound HTTP requests; they do not call external agents or modify your development PostgreSQL database. Run them from `backend`:

```bash
env -u PYTHONPATH ./venv/bin/python3.14 -m pytest -q tests
```


## Gemini LLM-as-a-Judge

The deterministic expected-text rule continues to run for ordinary test suites. Gemini judging is an explicit action on a saved result so a routine run does not unexpectedly consume API quota. After configuring `GEMINI_API_KEY` and restarting the backend, open **Results**, select a completed result, and click **Evaluate with Gemini**. AgentEval sends the saved prompt, expected output and actual response to Google Gemini and stores the judge report in the existing JSON evaluation-details field; no new database migration is required. The report includes a weighted 0–100 score, five 1–5 rubric scores, rationale and an improvement suggestion. The original deterministic score and pass/fail status are not changed. Judge calls require the optional `google-genai` package in `backend/requirements.txt` and may incur API usage/cost. Results can be revisited later in the same detail view; rerunning the judge replaces the prior Gemini report for that result.
