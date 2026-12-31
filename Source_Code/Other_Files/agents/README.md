# DevSquad HackFusion — Agents Only

This package contains ONLY Agno agents and multi-agent orchestration.
It does NOT implement FastAPI, database, authentication, notifications, or frontend.

Agents:
1. Citizen Intake Agent
2. Grievance Triage Agent
3. Duplicate Review Agent
4. SOP/RAG Review Agent
5. SLA Risk Review Agent
6. Officer Copilot Agno Team
7. Orchestrator

The backend teammate supplies duplicate candidates, retrieved SOP passages, official
category mappings and calculated SLA facts. The backend persists results and enforces
officer authentication/approval.

Setup (Python 3.11+):
    pip install -r requirements.txt
    cp .env.example .env
Set GROQ_API_KEY in .env, then:
    python examples/run_agents.py

Replace sample SOP material with official material. LLM recommendations are advisory.
Never auto-merge duplicates or execute routing/closure/notifications from an agent.
