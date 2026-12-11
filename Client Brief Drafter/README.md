# ClientBrief AI

**ClientBrief AI** is an autonomous, multi-agent client briefing platform designed for enterprise account teams, consulting practices, and executive leadership. It ingests unstructured client documents into a local vector store, orchestrates a three-agent reasoning pipeline with live Server-Sent Events (SSE) tracing, enforces strict claim-level grounding and role-based access control (RBAC), and dynamically binds validated insights into a styled corporate OpenXML (`.docx`) briefing document.

**Live Deployed App (Mock Mode):** [https://clientbriefingdrafter.onrender.com](https://clientbriefingdrafter.onrender.com)

---

## Live Demo & Screenshots

Explore the deployed application running in **Mock Mode** at [https://clientbriefingdrafter.onrender.com](https://clientbriefingdrafter.onrender.com):

### Application Workspace
![ClientBrief AI Workspace (Mock Mode)](docs/ClientBriefing.jpg)

### Multi-Agent Reasoning Pipeline & Brief Generation
![ClientBrief AI Multi-Agent Pipeline (Mock Mode)](docs/ClientBriefing%20Multi%20Agent.jpg)

---

## Problem Statement

Enterprise account teams spend hours manually synthesizing quarterly business reviews, risk registers, annual reports, and steering committee notes into executive briefings. This manual workflow is slow, prone to unverified claims, lacks consistent corporate formatting, and often exposes confidential risk items to unauthorized audiences.

**ClientBrief AI** solves this with:
- **Zero-Config Local RAG:** Extracts, chunks, and indexes `.pdf`, `.txt`, and `.md` client artifacts with sensitivity metadata (`Public`, `Internal`, `Confidential`).
- **Grounded Multi-Agent Reasoning:** Separates retrieval, synthesis, and verification into specialized agents so every statement carries inline source citations (`[C1]`, `[C2]`) and an auditable grounding score.
- **Automated OpenXML Assembly:** Programmatically injects structured JSON into a pre-styled `.docx` corporate template (`/backend/templates/client_brief_template.docx`) using `python-docx` and `lxml`.
- **RBAC Governance:** Enforces `Executive`, `Consultant`, and `Viewer` permissions at the API middleware and response serialization layers.

---

## Architecture

![ClientBrief AI Architecture](docs/Architecture%20Diagram.png)

<details>
<summary>Interactive Mermaid Architecture Diagram</summary>

```mermaid
flowchart LR
    U[React + Tailwind UI] -->|X-User-Role + SSE| API[FastAPI + RBAC Middleware]
    DOCS[Client Docs .pdf/.txt/.md] -->|Chunk & Embed| VS[(Local Vector Store)]
    API -->|Persisted Metadata & Briefs| DB[(SQLite / SQLAlchemy)]

    subgraph Multi-Agent Pipeline
        R[1. Researcher Agent] -->|Top-K Chunks + Citations| S[2. Synthesizer Agent]
        S -->|Structured 5-Section JSON| G[3. Guardrail / Reviewer Agent]
    end

    VS <--> R
    API --> R
    G -->|Verified JSON + Grounding Score| API
    G -->|OpenXML Binding| DOCX[python-docx + lxml Assembler]
    DOCX -->|One-Click Download| U
```

</details>

---

## Key Features

1. **Enterprise Repository Ingestion (RAG)**
   - Upload `.pdf`, `.txt`, or `.md` documents tagged by client name and sensitivity level.
   - Includes `/sample_data` with 3 realistic **Meridian Logistics Global** artifacts (Annual Report Summary, Confidential Project Risk Log, Steering Committee Meeting Notes) and a one-click **Load Sample Client** button.
2. **Multi-Agent Reasoning Pipeline (with Live Trace)**
   - **Researcher Agent:** Queries the vector store for client-specific chunks and assigns citation IDs (`[C1]`, `[C2]`, ...).
   - **Synthesizer Agent:** Generates a 5-section structured brief (`Executive Summary`, `Account Health`, `Key Risks`, `Strategic Opportunities`, `Recommended Next Steps`). Supports **Mock / Demo Mode** (no API key required), **Google Gemini API**, and **OpenAI API**.
   - **Guardrail / Reviewer Agent:** Audits every claim against retrieved chunks, attaches verified inline citations, flags unsupported statements, and computes a Grounding Score.
   - Streams step-by-step execution events to the UI via SSE (`/api/briefs/generate-stream`).
3. **OpenXML Document Assembly**
   - Binds structured JSON into `/backend/templates/client_brief_template.docx`, cloning styled risk table rows via `lxml` and preserving headers, footers, and typography.
4. **Role-Based Access Control (RBAC)**
   - `Viewer`: Read and download **Approved** briefs only; confidential risks are redacted.
   - `Consultant`: Upload documents, load sample data, and generate **Draft** briefs; confidential risk sections are redacted (`[REDACTED — Executive Clearance Required]`) and approval is restricted.
   - `Executive`: Full access to confidential risk sections and brief approval (`POST /api/briefs/{id}/approve`).

---

## Quickstart

### Option 1: Docker Compose (Recommended)

```bash
cp .env.example .env
docker-compose up --build
```
- **Frontend UI:** `http://localhost:3000`
- **Backend API & Swagger Docs:** `http://localhost:8000/docs`

### Option 2: Local Development

#### 1. Backend (Python 3.11+)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

#### 2. Frontend (Node 20+)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Running Tests & Linting

```bash
# Backend unit & API tests
cd backend
python -m pytest -v
ruff check app tests

# Frontend typecheck & production build
cd frontend
npm run build
```

---

## Project Structure

```text
├── .github/workflows/ci.yml      # GitHub Actions CI (Ruff, Pytest, Vite build)
├── backend/
│   ├── app/
│   │   ├── routers/              # Documents & Briefs FastAPI routers
│   │   ├── services/             # RAG vector store, LLM, Multi-Agent, OpenXML assembler
│   │   ├── config.py             # Pydantic Settings
│   │   ├── database.py           # SQLAlchemy SQLite setup
│   │   ├── models.py             # ORM models
│   │   ├── rbac.py               # Role middleware & redaction logic
│   │   └── schemas.py            # Pydantic v2 contracts
│   ├── templates/                # Pre-styled corporate .docx template
│   ├── tests/                    # Pytest unit & integration tests
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/client.ts         # Typed API & SSE client
│   │   ├── components/           # Header, DocumentRepository, BriefGenerator, BriefViewer
│   │   └── types/api.ts          # TypeScript interfaces
│   ├── nginx.conf
│   └── Dockerfile
├── sample_data/                  # Meridian Logistics Global mock client files
├── docker-compose.yml
└── .env.example
```
