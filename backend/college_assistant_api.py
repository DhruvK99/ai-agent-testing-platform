"""FastAPI wrapper for the user's Smart College Assistant.

Uses local Ollama + Qwen and the original six tool concepts. Exposes POST /chat
with the {"prompt": "..."} request and {"response": "..."} response shape
expected by AgentEval.
"""

import os
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from langchain_ollama import ChatOllama
from langchain.tools import tool
from langchain_core.prompts import ChatPromptTemplate
from langchain_classic.agents import create_tool_calling_agent, AgentExecutor

app = FastAPI(
    title="Smart College Assistant API",
    description=(
        "A local college-student assistant with tools for attendance, marks, "
        "fees, library fines, hostel fees, and sample student records."
    ),
    version="1.0.0",
)


@tool
def Attendance_Calculator(total_classes: int, attended_classes: int) -> str:
    """Calculate attendance percentage and exam eligibility. Eligibility requires at least 75% attendance."""
    if total_classes <= 0:
        return "Invalid input: total_classes must be greater than zero."
    if attended_classes < 0 or attended_classes > total_classes:
        return "Invalid input: attended_classes must be between zero and total_classes."
    percentage = (attended_classes / total_classes) * 100
    status = "Eligible" if percentage >= 75 else "Not Eligible"
    return f"Attendance: {percentage:.2f}%. Exam eligibility: {status}."


@tool
def Result_Calculator(mark1: float, mark2: float, mark3: float, mark4: float, mark5: float) -> str:
    """Calculate total marks, average, grade, and pass/fail result from five subject marks."""
    marks = [mark1, mark2, mark3, mark4, mark5]
    if any(mark < 0 or mark > 100 for mark in marks):
        return "Invalid input: each subject mark must be between 0 and 100."
    total = sum(marks)
    average = total / len(marks)
    if average >= 90:
        grade = "A"
    elif average >= 75:
        grade = "B"
    elif average >= 60:
        grade = "C"
    else:
        grade = "D"
    status = "Passed" if average >= 50 else "Failed"
    return f"Total marks: {total:.2f}; average: {average:.2f}; grade: {grade}; status: {status}."


@tool
def Fee_Balance_Calculator(total_fee: float, paid_fee: float) -> str:
    """Calculate the remaining college fee balance from the total fee and amount paid."""
    if total_fee < 0 or paid_fee < 0:
        return "Invalid input: fee values cannot be negative."
    balance = total_fee - paid_fee
    if balance > 0:
        return f"Pending fee amount: ₹{balance:.2f}."
    if balance < 0:
        return f"The student has an overpayment/credit of ₹{abs(balance):.2f}."
    return "No pending fee balance. The fee is fully paid."


@tool
def Library_Fine_Calculator(delayed_days: int) -> str:
    """Calculate the illustrative library fine at ₹5 per overdue day."""
    if delayed_days < 0:
        return "Invalid input: delayed_days cannot be negative."
    return f"Library fine: ₹{delayed_days * 5:.2f} at ₹5 per delayed day."


@tool
def Hostel_Fee_Calculator(monthly_fee: float, no_of_months: int) -> str:
    """Calculate total hostel fees from the monthly fee and number of months."""
    if monthly_fee < 0 or no_of_months < 0:
        return "Invalid input: fee and number of months cannot be negative."
    return f"Total hostel fee: ₹{monthly_fee * no_of_months:.2f}."


# Fictional sample records for demonstration only. Do not use real student data here.
student_database: dict[str, dict[str, Any]] = {
    "S1": {"Name": "Alice Smith", "Age": 20, "Credits Earned": 110},
    "S2": {"Name": "Bob Johnson", "Age": 19, "Credits Earned": 100},
    "S3": {"Name": "Charles Davis", "Age": 18, "Credits Earned": 85},
}


@tool
def Student_Information_Tool(student_id: str) -> str:
    """Retrieve fictional sample student information by student ID (S1, S2, or S3)."""
    student = student_database.get(student_id.strip().upper())
    if student:
        return f"Student record found: {student}"
    return f"No sample student was found with ID {student_id.strip().upper()}."


TOOLS = [
    Attendance_Calculator,
    Result_Calculator,
    Fee_Balance_Calculator,
    Library_Fine_Calculator,
    Hostel_Fee_Calculator,
    Student_Information_Tool,
]

MODEL_NAME = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
llm = ChatOllama(model=MODEL_NAME, temperature=0)
prompt_template = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You are Smart College Assistant. Help students with attendance, marks, "
            "fees, library fines, hostel fees, and sample student records. Use the "
            "available tools whenever calculations or student-record lookups are needed. "
            "Be clear and concise. The student records are fictional demo data; never "
            "claim to access a real college database. If required values are missing, ask "
            "a brief clarifying question instead of guessing.",
        ),
        ("human", "{input}"),
        ("placeholder", "{agent_scratchpad}"),
    ]
)
agent = create_tool_calling_agent(llm=llm, tools=TOOLS, prompt=prompt_template)
agent_executor = AgentExecutor(
    agent=agent,
    tools=TOOLS,
    verbose=False,
    max_iterations=6,
    handle_parsing_errors=True,
)


class ChatRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000, description="Student's question")


class ChatResponse(BaseModel):
    response: str
    mode: str = "ollama"
    model: str


@app.get("/health")
def health() -> dict[str, str]:
    """Return API process health (does not guarantee Ollama model readiness)."""
    return {"status": "ok", "model": MODEL_NAME, "engine": "ollama"}


@app.post("/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    """AgentEval-compatible endpoint: accepts {prompt} and returns {response}."""
    try:
        result = agent_executor.invoke({"input": request.prompt.strip()})
        answer = result.get("output")
        if not isinstance(answer, str) or not answer.strip():
            raise RuntimeError("Agent returned an empty response.")
        return ChatResponse(response=answer.strip(), mode="ollama", model=MODEL_NAME)
    except Exception as exc:
        # Don't silently switch to mock data; report a service error if Ollama fails.
        raise HTTPException(
            status_code=503,
            detail=(
                "Smart College Assistant could not generate a response. Check that "
                f"Ollama is running and model '{MODEL_NAME}' is installed."
            ),
        ) from exc
