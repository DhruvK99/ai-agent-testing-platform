# AgentEval — Agent evaluation and testing platform

AgentEval is a local web app for testing AI agents. You register an agent endpoint, group test cases into workflows, run the tests, and review scores, results, and state-leakage checks.

This is a development prototype. It runs on your own laptop. It is not a hosted service.

## Screenshots

![Dashboard](docs/screenshots/dashboard.png)

**Dashboard** — agents, workflows, test cases, recent runs, and pass rate in one place.

![Test Results](docs/screenshots/results.png)

**Results** — saved outputs, status, rule score, and latency for each test.

![State Leakage](docs/screenshots/state-leakage.png)

**State Leakage** — compare test-case orders to spot output that depends on order.

## What the app does

- **Dashboard** — shows agents, workflows, test cases, recent runs, and pass rate in one place.
- **Agents** — add an HTTP or HTTPS endpoint that accepts a prompt. Configure the request JSON, authentication, response path, and connection test.
- **Workflows** — group related test cases and set their order.
- **Test Cases** — save a prompt and an expected output for each check.
- **Test Runs** — pick an agent and a workflow, then run every test case. The run page shows live progress, output, latency, HTTP status, and errors.
- **Results** — inspect saved results for each test.
- **Evaluations** — optional Gemini judge on a saved result (needs an API key).
- **State Leakage** — compare test-case order permutations to spot output that depends on order.
- **Settings** — shows the backend configuration values that the backend reports.

## Requirements

- Node.js 20 or later
- Python 3.11 or later
- PostgreSQL (running locally, with a database you can use)
- Optional: a Google Gemini API key if you want to use Gemini judging or the Gemini demo agent

## Project structure

```
frontend/   React + Vite + TypeScript + Tailwind CSS
backend/    FastAPI + SQLAlchemy + Alembic
```

## 1. Set up the backend

From the project root:

```bash
cd backend

python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create your environment file:

```bash
cp .env.example .env
```

Edit `backend/.env`:

```dotenv
DATABASE_URL=postgresql+psycopg2://YOUR_USER:YOUR_PASSWORD@localhost:5432/YOUR_DATABASE
GEMINI_API_KEY=                  # optional
```

Leave `GEMINI_API_KEY` empty if you do not want Gemini features. Never commit `backend/.env`.

Apply the database migrations:

```bash
alembic upgrade head
```

## 2. Set up the frontend

In a second terminal, from the project root:

```bash
cd frontend
npm install
```

## 3. Run the app

Start the backend in its terminal:

```bash
cd backend
source venv/bin/activate          # Windows: venv\Scripts\activate
uvicorn app.main:app --reload
```

Start the frontend in the other terminal:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`.

The frontend sends API calls to `/api`, and Vite forwards them to `http://localhost:8000`. Keep both servers running.

API docs: `http://localhost:8000/docs`  
Health check: `http://localhost:8000/health`

## How to use the app

1. **Add an agent.** Open **Agents** and enter:
   - Name
   - Endpoint URL, for example `http://127.0.0.1:8003/chat`
   - Authentication, if the endpoint needs it
   - Request format in JSON, for example `{"prompt": "{{prompt}}"}`
   - Response path, for example `response` or `choices.0.message.content`
   - Use **Test Connection** to check the endpoint
2. **Create test cases.** Open **Test Cases** and save a prompt and an expected output.
3. **Create a workflow.** Open **Workflows**, create a workflow, and add its test cases in the order you want.
4. **Run the workflow.** Open **Test Runs**, choose the agent and workflow, and click **Run tests**. The run page shows progress and results.
5. **Review results.** Open **Results** to see output, status, latency, and diagnostics. Use **Evaluations** for an optional Gemini judge report.
6. **Check state leakage.** Open **State Leakage** to compare test orderings.

The app calls a real endpoint for each test. A connection test or a run can incur API cost on the agent you point it at.

## Demo agents

The `backend/` folder includes small local agents you can register in AgentEval. Run them from `backend/` in another terminal.

**Echo agent** — returns the prompt with a prefix. No API key needed.

```bash
uvicorn demo_agent:app --host 127.0.0.1 --port 8001
```

Use endpoint `http://127.0.0.1:8001/chat`, request `{"prompt": "{{prompt}}"}`, response path `response`.

**Customer support demo** — Gemini agent with fictional order data and read-only tools.

```bash
uvicorn customer_support_agent:app --host 127.0.0.1 --port 8003
```

Use endpoint `http://127.0.0.1:8003/chat`, request `{"prompt": "{{prompt}}"}`, response path `response`. See `backend/README.md` for sample prompts. This agent needs `GEMINI_API_KEY` for Gemini answers; without a key it returns a labelled local fallback.

**Stateful demo** — stores a value per browser session. Useful for the State Leakage page.

```bash
uvicorn stateful_demo_agent:app --host 127.0.0.1 --port 8002
```

## Backend tests

The tests use an in-memory SQLite database and mock outbound HTTP calls. They do not touch your PostgreSQL database.

```bash
cd backend
source venv/bin/activate          # Windows: venv\Scripts\activate
python -m pytest -q tests
```

## Frontend build check

```bash
cd frontend
npm run build
```

## Future work

Possible next steps:

- AI test-case generation
- Regression testing between runs
- Tool-call and trajectory evaluation
- User accounts and access control
- A hosted demo with a managed database and a durable job queue

See [`docs/roadmap.md`](docs/roadmap.md) for the full roadmap.

## Limitations

- This is a local prototype, not a production service.
- There is no login or access control. Do not expose it to the internet as-is.
- Test runs use in-process background tasks. A server restart stops a run that is in progress.
- There is no CORS setup. The frontend should use the Vite proxy.
- The rule evaluator checks expected text and whitespace, not meaning. Gemini judging is optional and separate.
- State Leakage compares order permutations. It reports possible order sensitivity, not proof of memory leakage.
- The app permits local and private-network agent endpoints for local testing. Add outbound allowlisting and secure credential storage before any public use.
- The demo agents use fictional data.

**License:** No license is provided. All rights are reserved.
