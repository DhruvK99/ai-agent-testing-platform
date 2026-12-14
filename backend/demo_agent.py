from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

class PromptRequest(BaseModel):
    prompt: str

@app.post("/chat")
def chat(request: PromptRequest):
    return {
        "response": f"Demo agent received: {request.prompt}"
    }