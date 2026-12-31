# Agentic AI-Powered Grievance Redressal System (Sahayak AI)

**Team:** DevSquad  
**Event:** HackFusion 4.0  
**Repository:** https://github.com/kanha9657/DevSquad  

## 1. Project Overview
**Sahayak AI** is an agentic civic grievance redressal platform that automates complaint intake, multilingual translation, RAG-based category classification, multi-department task routing, field repair verification, recurring hotspot detection, and proactive SLA escalation. It pairs a **Node.js/Express** operational backend (MongoDB, Socket.IO, Cloudinary) with a **Python FastAPI** multi-agent AI microservice (Agno, Groq LLMs, Google Gemini embeddings, ChromaDB, and Langfuse observability).

## 2. System Architecture

```text
[ React + Vite Frontend (Sahayak AI) ]
                 │  REST API / Socket.IO
                 ▼
[ Node.js + Express Backend ] (backend/app.js)
   ├── Controllers: complaint, officer, worker, admin, escalation, internal,
   │                auth, notification, solution, coupon, withdrawal
   ├── Middleware:  auth, role (RBAC), validate, rateLimit, upload, error
   ├── Config:      database (MongoDB), cloudinary, socket.io, env, constants
   └── Models (16): complaint, grievanceTask, incident, aiJob, auditLog,
                    category, department, user, notification, solution,
                    solutionReaction, counter, coupon, withdrawal, bankDetail, auth
                 │  HTTP (internal microservice calls)
                 ▼
[ FastAPI Agentic AI Microservice ] (ai-service/main.py)
   ├── Agents:      orchestrator, intake, translator_agent,
   │                complaint_formatter_agent, grievance_category_RAG,
   │                department_coordination_agent, officer_assistant_agent,
   │                repair_verification, proactive_sla, escalation_agent, rag_agent
   ├── Pipeline:    assessment, security, redact, similarity, history,
   │                backend_client, tracing
   ├── Routes:      routes/hotspot.py, routes/policy.py
   ├── Vector DB:   ChromaDB (ai-service/db/chromadb/)
   ├── Datasets:    department_directory.csv, grievance_category_master.csv,
   │                mock_grievance_history.csv
   └── Telemetry:   observability.py (Langfuse v5.3.0)


   3. HackFusion 4.0 — 7 Extensions Mapping#ExtensionCode Modules Implementing It01Live Policy & Schema Changesai-service/routes/policy.py, backend/models/category.model.js, backend/categories_seed.json, ai-service/agents/ingest_category.py02Prompt Injection & PII Defenseai-service/pipeline/security.py, ai-service/pipeline/redact.py, backend/middleware/validate.middleware.js, backend/middleware/rateLimit.middleware.js03Department Task Dependencies & Hand-off Loopsai-service/agents/department_coordination_agent.py, ai-service/agents/orchestrator.py, backend/models/grievanceTask.model.js, backend/models/department.model.js04Field Verification & Anti-Spoofingai-service/agents/repair_verification.py, backend/controllers/worker.controller.js, backend/config/cloudinary.js, backend/middleware/upload.middleware.js
   05 Offline Retries & Silent Citizensbackend/models/aiJob.model.js, backend/controllers/internal.controller.js, backend/controllers/notification.controller.js, backend/config/socket.js06Recurring Hotspot Root-Cause Analysisai-service/routes/hotspot.py, ai-service/pipeline/similarity.py, ai-service/pipeline/history.py, ai-service/agents/ingest_history.py, backend/models/incident.model.js07Dispute & SLA Escalationai-service/agents/proactive_sla.py, ai-service/agents/escalation_agent.py, backend/controllers/escalation.controller.js, backend/models/auditLog.model.js4. Additional Civic & Engagement ModulesMultilingual Intake & Formatting: translator_agent.py, intake.py, complaint_formatter_agent.pyOfficer Decision Support: officer_assistant_agent.py, officer.controller.jsCommunity Solutions & Incentives: solution.controller.js, solution.model.js, solutionReaction.model.js, coupon.controller.js, withdrawal.controller.js, bankDetail.model.jsAPI Testing Collection: backend/docs/Sahayak-AI.postman_collection.json5. Folder StructureDevSquad/
├── 01_Source_Code/
│   ├── Frontend/             # React + Vite client
│   ├── Backend/              # Node.js Express API + FastAPI ai-service/
│   ├── Database/             # categories_seed.json, CSV datasets, ChromaDB setup
│   └── Other_Files/          # Postman collection & helper scripts
├── 02_Documentation/
│   ├── README.md
│   ├── Project_Overview.pdf
│   └── Architecture_Diagram.png
├── 03_Demo/
│   └── Screenshots/
├── 04_Test_Cases/
│   ├── Test_Cases.pdf
│   └── Sample_Test_Data/     # CSVs & validation test payloads
├── 05_Presentation/
│   └── Project_Presentation.pptx
└── 06_Setup_Instructions/
    ├── Installation_Guide.md
    ├── Requirements.txt
    └── Environment_Configuration.md
6. Setup & RunSee 06_Setup_Instructions/Installation_Guide.md and 06_Setup_Instructions/Environment_Configuration.md.7. Known Limitations & External CredentialsAPI Rate Limits: Bulk ChromaDB ingestion can hit free-tier 429 RESOURCE_EXHAUSTED limits on Gemini embeddings/Groq LLMs; startup ingestion is gated via RUN_INGEST_ON_STARTUP.External Services: Requires valid credentials for MongoDB, Cloudinary, Groq, Google Gemini, and Langfuse.Testing: Automated validation cases are in ai-service/tests/validation_cases.py, test_chroma.py, test_department_agent.py, and backend/docs/Sahayak-AI.postman_collection.json.

## Observability & Tracing (Langfuse)

We use **Langfuse** to monitor LLM calls, trace execution workflows, and track latency/token usage across the application.

- **Live Traces Dashboard:** [View Langfuse Traces](https://us.cloud.langfuse.com/project/cmy7jvaol00btad0env17ea87/traces)

### What to Check
- End-to-end execution traces for key user requests
- Prompt/response logs and intermediate steps
- Latency and token usage metrics

> **Note:** If you are running the project locally, configure your own Langfuse credentials (`LANGFUSE_HOST`, `LANGFUSE_PUBLIC_KEY`, and `LANGFUSE_SECRET_KEY`) as documented in `06_Setup_Instructions/Environment_Configuration.md`.