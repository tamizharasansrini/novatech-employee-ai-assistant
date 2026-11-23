# NovaTech Employee AI Assistant

A local RAG chatbot that answers employee questions from markdown HR, leave, payroll, IT, and company policy documents with source citations.

![Python](https://img.shields.io/badge/Python-blue) ![FastAPI](https://img.shields.io/badge/FastAPI-009485) ![LangChain](https://img.shields.io/badge/LangChain-green) ![LangGraph](https://img.shields.io/badge/LangGraph-purple) ![ChromaDB](https://img.shields.io/badge/ChromaDB-orange) ![Groq](https://img.shields.io/badge/Groq-red)

## Screenshots

No screenshot files are present in `docs/screenshots/` in this checkout, so no image links are included here.

## Features

- Grounded answers with source chips that open a document preview panel.
- Streaming responses over server-sent events (SSE), with a stop control.
- Short session memory and follow-up query rewriting for conversational questions.
- Intent classification that separates small talk from company questions.
- Relevance threshold that discards weak matches and returns a fixed no-information answer.
- Admin document upload with automatic re-index from the Documents page.
- Knowledge base browser with search and document reading.
- Chat history in browser local storage, including recent chats and full history.
- Source preview panel with lightweight highlight of related terms.
- Thumbs up/down feedback stored in a JSONL log.
- Dark mode with system, light, and dark preferences.
- Keyboard shortcuts: `/` focuses the input, `Ctrl/Cmd+K` starts a new chat, and `Esc` closes overlays.

## Architecture

```mermaid
flowchart LR
  UI[Frontend] --> API[FastAPI]
  API --> WF[LangGraph workflow]
  WF --> RQ[rewrite_query]
  RQ --> CL[classify]
  CL -->|small talk| ST[smalltalk]
  CL -->|company question| RET[retrieve]
  RET --> CH[(ChromaDB)]
  RET --> FE[FastEmbed embeddings]
  RET --> GEN[generate]
  GEN --> LLM[Groq LLM]
  MD[Markdown files] --> LOAD[loader]
  LOAD --> SPLIT[splitter]
  SPLIT --> EMB[embeddings]
  EMB --> CH
  FE --> CH
```

The browser sends chat requests to FastAPI, which keeps short session memory and routes work through LangGraph.
LangGraph rewrites follow-up questions, classifies intent, and sends small talk directly to a friendly response.
Company questions retrieve relevant markdown chunks from ChromaDB using FastEmbed embeddings.
The generate node sends only approved context and history to the Groq LLM and returns source filenames to the UI.
Ingestion rebuilds the Chroma collection from markdown files using header-aware splitting and normalized embeddings.

## Tech stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| UI | HTML, CSS, vanilla JavaScript | Chat workspace, history, source preview, admin panel, themes, and shortcuts. |
| API | FastAPI, Uvicorn | HTTP routing, SSE streaming, validation, CORS, and static frontend hosting. |
| Orchestration | LangGraph, LangChain | Rewrite, classify, retrieve, generate, and small talk workflow nodes. |
| Retrieval | ChromaDB, langchain-chroma | Persistent vector storage and similarity search. |
| Embeddings | fastembed, langchain-community | Lightweight CPU embeddings with `BAAI/bge-small-en-v1.5`, cached under `.cache/fastembed`. |
| LLM | Groq, langchain-groq | Grounded answer generation and follow-up query rewriting. |
| Configuration | python-dotenv, pydantic-settings | Environment-backed settings loaded from the project-root `.env`. |
| Testing | pytest | Offline tests for API, graph nodes, retrieval, documents, knowledge, and streaming. |

## Project structure

```text
company-employee-ai-assist/
├── .env.example
├── .gitignore
├── .python-version
├── README.md
├── render.yaml
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   ├── documents.py
│   │   │   ├── knowledge.py
│   │   │   └── routes.py
│   │   ├── graph/
│   │   │   ├── __init__.py
│   │   │   ├── nodes.py
│   │   │   ├── state.py
│   │   │   ├── streaming.py
│   │   │   └── workflow.py
│   │   ├── rag/
│   │   │   ├── __init__.py
│   │   │   ├── chain.py
│   │   │   ├── embeddings.py
│   │   │   ├── indexing.py
│   │   │   ├── ingest_service.py
│   │   │   ├── loader.py
│   │   │   ├── llm.py
│   │   │   ├── prompts.py
│   │   │   ├── retriever.py
│   │   │   ├── splitter.py
│   │   │   └── vectorstore.py
│   │   └── schemas/
│   │       ├── __init__.py
│   │       └── chat.py
│   ├── scripts/
│   │   ├── chat_cli.py
│   │   ├── chat_graph_cli.py
│   │   └── ingest.py
│   └── tests/
│       ├── __init__.py
│       ├── test_api.py
│       ├── test_documents.py
│       ├── test_feedback.py
│       ├── test_graph_nodes.py
│       ├── test_knowledge.py
│       ├── test_retriever.py
│       └── test_stream.py
├── data/
│   └── company_docs/
│       ├── company_overview.md
│       ├── contacts_directory.md
│       ├── holidays_2026.md
│       ├── hr_policies.md
│       ├── it_support.md
│       ├── learning_development.md
│       ├── leave_policy.md
│       ├── payroll_benefits.md
│       ├── travel_reimbursement.md
│       └── working_hours_attendance.md
├── frontend/
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       └── app.js
└── vectorstore/
    └── .gitkeep
```

Generated caches (`.cache/`, `__pycache__/`), the local `.env`, and vectorstore data files are omitted.

## Setup and run

### Windows PowerShell

```powershell
git clone <repository-url>
cd company-employee-ai-assist
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
copy .env.example .env
```

Open `.env` and set `GROQ_API_KEY` to your Groq key and `ADMIN_TOKEN` to a strong, unique token. Do not commit `.env`.

```powershell
python backend/scripts/ingest.py
cd backend
uvicorn app.main:app --reload --port 8070
```

Open <http://localhost:8070>.

On macOS/Linux, activate the environment with `source venv/bin/activate` and copy the template with `cp .env.example .env`; the remaining Python commands are the same.

## Configuration

| Setting | Meaning |
| --- | --- |
| `GROQ_API_KEY` | API key used to call Groq for generation and query rewriting. |
| `GROQ_MODEL` | Groq chat model name reported by the health endpoint. |
| `EMBEDDING_MODEL` | FastEmbed model used for documents and queries. |
| `FASTEMBED_CACHE_DIR` | Project-local directory for downloaded embedding model files. |
| `CHROMA_DIR` | Directory where the Chroma vectorstore is persisted. |
| `DOCS_DIR` | Directory containing source markdown documents. |
| `CHUNK_SIZE` | Maximum size of each recursive text chunk. |
| `CHUNK_OVERLAP` | Overlap between consecutive text chunks. |
| `TOP_K` | Maximum number of candidate chunks retrieved from Chroma. |
| `RELEVANCE_THRESHOLD` | Minimum relevance score required before a chunk enters the prompt. |
| `MAX_SOURCES` | Maximum number of source chips shown with an answer. |
| `COLLECTION_NAME` | Name of the Chroma collection used by the app. |
| `ADMIN_TOKEN` | Shared token required by all admin document endpoints. |
| `MAX_UPLOAD_KB` | Maximum size in kilobytes for each uploaded markdown file. |

If Groq returns `model_not_found`, list the models available to your API key and update `GROQ_MODEL` in `.env`.

## How to add or update company documents

- Open the Documents page, unlock it with `ADMIN_TOKEN`, upload one or more `.md` files, and the UI will re-index automatically after a successful upload.
- Or place `.md` files in `data/company_docs/` and run `python backend/scripts/ingest.py`.
- Use the Documents page to preview or delete files; after a direct delete or filesystem edit, run the re-index step again.

## Deployment

`render.yaml` defines one free-tier Render web service. Render supplies `PORT`, and the start command is:

```bash
cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

Set `GROQ_API_KEY` and `ADMIN_TOKEN` in the Render dashboard; both are declared with `sync: false`. On startup the app warms the embedding model, then indexes the bundled documents in the background if the Chroma collection is empty. While that runs, `/api/health` reports `documents_indexed: 0` and `"indexing": true`, and chat requests get a friendly loading message instead of an error.

Live URL: `https://<your-render-service>.onrender.com`

- The free tier has an ephemeral filesystem: uploaded documents and the local vectorstore are lost on restart, so only the bundled markdown files remain. Re-upload files after a restart.
- Free-tier instances sleep when idle. The first load after a cold start can take about a minute while the instance wakes and the embedding model is downloaded into `.cache/fastembed`.

## API endpoints

Admin document endpoints require the `X-Admin-Token` header.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/chat` | Run the graph synchronously and return the answer, sources, session id, and intent. |
| `POST` | `/api/chat/stream` | Stream answer tokens and completion metadata as SSE events. |
| `POST` | `/api/feedback` | Store a thumbs up/down rating with question, answer, and sources. |
| `GET` | `/api/feedback/stats` | Return up/down feedback counts. |
| `POST` | `/api/chat/reset` | Clear in-memory history for a session id. |
| `GET` | `/api/health` | Return service status, model name, indexed chunk count, and `indexing` flag. |
| `GET` | `/api/documents` | List markdown documents with size and modification time. |
| `GET` | `/api/documents/{filename}` | Preview one markdown document. |
| `POST` | `/api/documents/upload` | Upload one or more markdown documents. |
| `DELETE` | `/api/documents/{filename}` | Delete one markdown document. |
| `POST` | `/api/documents/reindex` | Rebuild the vectorstore from the current documents. |
| `GET` | `/api/knowledge` | List documents with derived titles and short summaries. |
| `GET` | `/api/knowledge/{filename}` | Read one knowledge document. |

## Testing

```bash
pytest backend/tests -q
```

The tests are offline and stub the model and graph boundary, so no Groq call is made.

## Example questions to try

| Question | Expected short answer | Source |
| --- | --- | --- |
| How long is probation? | Probation is 6 months. | `hr_policies.md` |
| What is the dress code? | The dress code is business casual. | `hr_policies.md` |
| How much annual leave does an employee get? | Annual leave is 12 days per calendar year. | `leave_policy.md` |
| When is a medical certificate required for sick leave? | A medical certificate is required after more than 2 consecutive sick leave days. | `leave_policy.md` |
| When is salary credited? | Salary is credited on the last working day of each month. | `payroll_benefits.md` |
| What is the tax declaration deadline? | The tax declaration deadline is January 31. | `payroll_benefits.md` |
| How do employees reset a password? | Employees reset passwords in the self-service portal. | `it_support.md` |
| When was NovaTech Solutions founded? | NovaTech Solutions was founded in 2012. | `company_overview.md` |

## Design decisions

- RAG avoids fine-tuning: policy text stays in editable markdown files and answers remain auditable through sources.
- Markdown header chunking preserves section context and improves retrieval precision over fixed raw text blocks.
- A relevance threshold prevents weak matches from entering the prompt and supports a clear no-information answer.
- LangGraph makes the rewrite, classify, retrieve, generate, and small talk steps explicit and easy to test.

## Limitations and future work

- Add login and role-based access instead of a shared admin token.
- Add PDF and DOCX ingestion with layout-aware extraction.
- Add retrieval and answer evaluation metrics with a labelled test set.
- Mount a persistent volume for uploaded documents on a paid hosting plan.

## License

Educational use only. NovaTech Solutions is a fictional company created for this college project; all company data is sample data.
