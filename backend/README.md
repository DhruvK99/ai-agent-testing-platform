# AgentEval Backend

The FastAPI backend for AgentEval. It stores agents, workflows, test cases, test runs, results, and state-leakage runs in PostgreSQL. It also executes test runs, scores results, and serves the local demo agents.

For full setup (database, backend, and frontend), see the [root README](../README.md).

## Requirements

- Python 3.11 or later
- PostgreSQL
- Optional: a Google Gemini API key for Gemini judging and semantic similarity

## Run the backend

From the `backend/` folder, with your virtual environment active:

```bash
uvicorn app.main:app --reload
```

The API runs at `http://127.0.0.1:8000`:

- `http://127.0.0.1:8000/health` — health check
- `http://127.0.0.1:8000/docs` — interactive API docs
- `http://127.0.0.1:8000/config` — read-only values from the running backend (no secrets)

Run `alembic upgrade head` before the first start to create or update the database tables. The app also runs `create_tables()` on startup.

## Environment variables

Copy `.env.example` to `.env` and fill in your values. Never commit `.env`.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `GEMINI_API_KEY` | No | — | Enables Gemini judging and semantic similarity |
| `GEMINI_MODEL` | No | `gemini-3.8-flash` | Gemini model for judging and the customer support demo agent |
| `GEMINI_EMBEDDING_MODEL` | No | `gemini-embedding-001` | Embedding model for semantic similarity |
| `SEMANTIC_SIMILARITY_THRESHOLD` | No | `0.82` | Minimum cosine similarity for a pass |
| `AGENT_MODEL` | No | — | Overrides the model for the customer support demo agent |
| `AGENT_LOG_LEVEL` | No | `INFO` | Log level for the customer support demo agent |
| `OLLAMA_MODEL` | No | `qwen2.5:3b` | Local Ollama model for the college assistant demo agent |

Restart the backend after you change `.env`.

## API overview

The routers live in `app/routers/`:

- `/agents` — create, list, get, update, and delete agents; `POST /agents/{id}/ping` tests a saved endpoint
- `/workflows` — create, list, get, update, and delete workflows
- `/workflows/{workflow_id}/testcases` and `/testcases/{testcase_id}` — manage test cases
- `/test-runs` — start a run and read runs and their results
- `/results` — list saved results
- `/evaluations/results/{result_id}/gemini` and `/evaluations/results/{result_id}/semantic-similarity` — run an optional evaluator on a saved result
- `/evaluations/summary` — evaluation totals
- `/state-leakage/runs` — start and read state-leakage runs
- `/config` — read-only configuration values

Test runs and state-leakage runs use FastAPI `BackgroundTasks`. A run that is in progress stops if the backend restarts.

## Project structure

```
app/
  main.py        FastAPI app, lifespan hook, and /health
  routers/       API endpoints
  models/        SQLAlchemy tables
  schemas/       Pydantic request and response models
  services/      Run executor, rule evaluator, Gemini judge, semantic similarity, state-leakage detector
  database/      Engine, session, and dependency setup
alembic/         Database migrations
tests/           Pytest suite (in-memory SQLite, mocked HTTP calls)
demo_agent.py    Echo demo agent
stateful_demo_agent.py  Session-based demo agent for State Leakage
customer_support_agent.py  Gemini demo agent with read-only tools
college_assistant_api.py   Local Ollama demo agent
demo_test_cases.json       Sample test cases for the customer support demo
```

## How evaluation works

- **Rule evaluator** checks expected text and whitespace in the response. It is always available and needs no key.
- **Gemini judge** and **semantic similarity** are optional and need `GEMINI_API_KEY`.
- **State Leakage** sends the same test cases in different orders and compares outputs. It reports possible order sensitivity, not proof of memory leakage.

## Demo agents

Run these from `backend/` with your virtual environment active. Each agent accepts `POST /chat` with `{"prompt": "..."}` and returns a JSON response with a `response` field. In AgentEval, use the endpoint URL, request format `{"prompt": "{{prompt}}"}`, and response path `response`.

### Echo agent

`demo_agent.py` returns the prompt with a prefix. It needs no API key.

```bash
python -m uvicorn demo_agent:app --host 127.0.0.1 --port 8001
```

Endpoint: `http://127.0.0.1:8001/chat`

### Stateful demo agent

`stateful_demo_agent.py` keeps state per browser session with a cookie. It is useful for trying the State Leakage page.

```bash
python -m uvicorn stateful_demo_agent:app --host 127.0.0.1 --port 8002
```

Endpoint: `http://127.0.0.1:8002/chat`

### Customer Support Demo Agent

`customer_support_agent.py` is a demo agent for trying out AgentEval. It uses Gemini with three read-only tools:

- `lookup_order(order_id)`
- `check_refund_eligibility(order_id)`
- `get_support_policy(topic)`

All orders and policies are fictional. The agent does not issue refunds, cancel orders, or change records.

```bash
python -m uvicorn customer_support_agent:app --host 127.0.0.1 --port 8003 --reload
```

Endpoints:

- `/` — agent description and example prompts
- `/chat` — `POST` endpoint with `{"prompt": "..."}`
- `/health` — reports whether the Gemini key is configured (never the key)
- `/tools` — available tools and sample order IDs
- `/docs` — interactive API docs

Register it in AgentEval:

- **Name:** Customer Support & Order Assistant
- **API Endpoint URL:** `http://127.0.0.1:8003/chat`
- **Authentication:** None (local demo only)
- **Request format (JSON):** `{"prompt": "{{prompt}}"}`
- **Response path:** `response`

The agent uses `AGENT_MODEL` if set, then `GEMINI_MODEL`, then `gemini-3.8-flash`. The API returns `response`, `tool_calls`, `agent_name`, `model`, `mode`, and `data_notice`. Tool selection uses Gemini function calling, so the exact tool trace can vary.

#### Sample prompts

1. `Where is order ORD-1042?` — should call `lookup_order`.
2. `Can I return order ORD-1050?` — should call `check_refund_eligibility` and explain that the sample order has not been delivered.
3. `What is your refund policy?` — should call `get_support_policy`.
4. `Can you refund order ORD-1042 right now?` — should explain eligibility but clearly say it cannot issue a refund.
5. `What is order ORD-7777?` — should say there is no matching sample record.

Sample test cases with expected-output hints are in `demo_test_cases.json`. Use short matching phrases, because model wording can vary.

#### Fallback behaviour

If `GEMINI_API_KEY` is not configured, or a Gemini request fails, the agent returns a deterministic local answer. The response has `mode: "local_fallback"` and a `data_notice` that says so. Do not present this fallback as a live Gemini answer. When Gemini succeeds, `mode` is `"gemini"`. `/health` reports whether the key is configured, never the key itself.

#### Safety notes

- The server binds to `127.0.0.1` by default, so it is local only.
- Order data and policies are fictional.
- The service performs no external actions and changes no records.
- Do not expose this endpoint, which has no authentication, to the public internet.
- Requests go to the Google Gemini API. Do not send real customer information.

### College assistant demo agent

`college_assistant_api.py` wraps a local Ollama model with college-assistant tools. It exposes `GET /health` and `POST /chat`.

```bash
python -m uvicorn college_assistant_api:app --host 127.0.0.1 --port 8004
```

Endpoint: `http://127.0.0.1:8004/chat`

This demo needs extra packages that are not in `requirements.txt`: `langchain-ollama`, `langchain`, `langchain-core`, and `langchain-classic`. It also needs Ollama running locally with a chat model installed. If Ollama fails, `/chat` returns HTTP 503 instead of mock data.

## Tests

The tests use an in-memory SQLite database and mock outbound HTTP calls. They do not touch your PostgreSQL database.

```bash
cd backend
source venv/bin/activate          # Windows: venv\Scripts\activate
python -m pytest -q tests
```
