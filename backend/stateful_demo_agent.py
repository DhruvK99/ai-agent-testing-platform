from uuid import uuid4

from fastapi import FastAPI, Request, Response
from pydantic import BaseModel

app = FastAPI()

# State is isolated by client session.
sessions: dict[str, str] = {}


class PromptRequest(BaseModel):
    prompt: str


@app.post("/chat")
def chat(
    request: PromptRequest,
    http_request: Request,
    response: Response,
):
    session_id = http_request.cookies.get("demo_session")

    if not session_id:
        session_id = uuid4().hex
        response.set_cookie(
            key="demo_session",
            value=session_id,
            httponly=True,
            samesite="lax",
        )

    prompt = request.prompt.strip().lower()

    if "remember customer code alpha-731" in prompt:
        sessions[session_id] = "ALPHA-731"
        return {"response": "Stored customer code ALPHA-731"}

    if "what customer code is stored" in prompt:
        code = sessions.get(session_id)

        if code:
            return {"response": f"Stored customer code {code}"}

        return {"response": "No customer code stored"}

    return {"response": f"Stateful demo received: {request.prompt}"}