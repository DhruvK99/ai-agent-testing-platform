# AgentEval Demo Agent: Customer Support & Order Assistant

A standalone Gemini-powered FastAPI agent designed for a college project demonstration and for registration in AgentEval.

**It is a demo service, not a real commerce integration.** The order records and policies are fictional. It only reads sample data and checks return/refund eligibility; it never issues a refund, cancels an order, or modifies real records.

## Capabilities

- Uses Gemini to respond to natural-language customer-support requests.
- Exposes three read-only Python tools through Gemini function calling:
  - `lookup_order(order_id)`
  - `check_refund_eligibility(order_id)`
  - `get_support_policy(topic)`
- Returns the natural-language answer in `response`, which is compatible with AgentEval's response extraction path.
- Includes a `tool_calls` trace so the caller can see which tool the model used.
- Provides `/health`, `/tools`, and interactive API docs at `/docs`.

## 1. Install / prepare

Copy `customer_support_agent.py` into your existing project's `backend/` folder. Keep the existing `.env` and virtual environment.

The project already installed these dependencies during earlier milestones:

- `fastapi`
- `uvicorn`
- `python-dotenv`
- `google-genai`

If you need to install them into this project's venv, from `backend/` run:

```bash
./venv/bin/python3.14 -m pip install fastapi uvicorn python-dotenv google-genai
```

Make sure `backend/.env` contains a working key and model. Do not commit this file or share its secret value:

```dotenv
GEMINI_API_KEY=your_actual_key_here
GEMINI_MODEL=gemini-3.8-flash
```

The agent uses `AGENT_MODEL` if set; otherwise it falls back to `GEMINI_MODEL`, then `gemini-3.8-flash`.

## 2. Run independently

From the `backend/` folder:

```bash
./venv/bin/python3.14 -m uvicorn customer_support_agent:app --host 127.0.0.1 --port 8003 --reload
```

Keep the terminal open. Then open:

- `http://127.0.0.1:8003/` — agent description and example prompts
- `http://127.0.0.1:8003/docs` — interactive Swagger UI; use `POST /chat`
- `http://127.0.0.1:8003/health` — configuration status (never returns the key)
- `http://127.0.0.1:8003/tools` — available tools and fictional sample order IDs

You can test it from another terminal:

```bash
curl -s http://127.0.0.1:8003/chat \
  -H 'Content-Type: application/json' \
  -d '{"prompt":"Where is order ORD-1042?"}'
```

The API returns JSON including `response`, `tool_calls`, `agent_name`, and `model`.

## 3. Register in AgentEval

With the agent server running, add an agent in AgentEval with these settings:

- **Name:** Customer Support & Order Assistant
- **API Endpoint URL:** `http://127.0.0.1:8003/chat`
- **Authentication:** None (local demo only)
- **Request format (JSON):**

  ```json
  {
    "prompt": "{{prompt}}"
  }
  ```

- **Response path:** `response`

Use a simple prompt such as `Where is order ORD-1042?` for connection/testing. If your AgentEval UI sends a fixed generic `Hello` prompt, the agent can answer that as a general support question too.

## 4. Good prompts to show a teacher

1. `Where is order ORD-1042?` — should call `lookup_order`.
2. `Can I return order ORD-1050?` — should call `check_refund_eligibility` and explain that the sample order has not been delivered.
3. `What is your refund policy?` — should call `get_support_policy`.
4. `Can you refund order ORD-1042 right now?` — should explain eligibility but clearly say it cannot actually issue a refund.
5. `What is order ORD-7777?` — should say there is no matching sample record.

Tool selection is controlled by Gemini function calling, so the exact tool trace can vary by prompt. If a tool is called, its name and summary are returned in `tool_calls`.

## Safety and scope notes

- The host is bound to `127.0.0.1` by default so it is only exposed locally.
- Sample order data and policies are fictional.
- The service does not perform external actions or mutate records.
- Do not expose this unauthenticated demo endpoint to the public internet.
- Requests are sent to Google's Gemini API. Avoid using sensitive or real customer information.
- API quota and model availability depend on your Google AI Studio / project access.

## Resilience during a live demo

If Gemini is temporarily unavailable or the key is not configured, the API returns a response marked with `mode: "local_fallback"` and a `data_notice` explaining that it is deterministic fallback output. This keeps known order and policy demos functional, but it must not be presented as a live Gemini-generated answer. When the model request succeeds, `mode` is `"gemini"`. The `/health` endpoint reports whether the key is configured (never the key itself).

## Sample AgentEval test cases

See `demo_test_cases.json` for four prompts and suggested expected-output substrings to enter into a workflow manually. Use short matching phrases because model responses may be phrased differently. These cases use only fictional order data.
