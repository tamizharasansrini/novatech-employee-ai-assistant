# Company Employee AI Assist

A local, document-grounded assistant for employee questions. It answers from internal
company documents (HR, leave, IT and general policies), cites the source files it used,
and gives a fixed "contact HR or your manager" answer when the documents do not contain
a relevant answer. The UI is a clean chat workspace with a black sidebar, yellow accent
and white chat area.

NovaTech Solutions is a fictional company created for this college project. All company data is sample data.

## Features

- Answers questions only from indexed company documents.
- Rewrites follow-up questions into standalone questions using recent chat history.
- Separates small talk from document questions before retrieval.
- Filters retrieved chunks by a configurable relevance threshold.
- Shows at most two unique source files per answer.
- Warns with a fixed answer instead of inventing information when retrieval is empty.
- Keeps the latest five recent chats in browser localStorage.
- Exposes health, chat and reset endpoints through FastAPI.

## Tech Stack

  - **Frontend:** vanilla HTML, CSS and JavaScript
- **API:** FastAPI and Uvicorn
- **Orchestration:** LangGraph and LangChain
- **LLM:** Groq (`langchain-groq`)
- **Retrieval:** ChromaDB with HuggingFace embeddings (`BAAI/bge-small-en-v1.5`)
- **Tests:** pytest

## Architecture

```text
Frontend -> FastAPI -> LangGraph (rewrite -> classify -> retrieve -> generate) -> ChromaDB + Groq
```

1. The browser posts a message and optional session id to `/api/chat`.
2. FastAPI keeps a short in-memory history per session and calls the graph.
3. `rewrite` makes the latest question standalone; `classify` routes greetings to
   `smalltalk` and policy questions to `retrieve`.
4. `retrieve` searches ChromaDB with relevance scores, filters weak chunks and builds
   prompt context. If nothing is relevant, the graph ends with the fixed no-info answer.
5. `generate` asks Groq for a short grounded answer using only that context.

## Folder Structure

```text
company-employee-ai-assist/
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI routes
│   │   ├── graph/        # LangGraph state, nodes and workflow
│   │   ├── rag/          # Loader, splitter, embeddings, vectorstore, retriever, prompts, LLM
│   │   ├── schemas/      # Request/response models
│   │   ├── config.py     # Environment-backed settings
│   │   └── main.py       # App entry point and static frontend mount
│   ├── scripts/          # Document ingestion and CLI helpers
│   ├── tests/            # Offline pytest suite
│   └── requirements.txt
├── data/company_docs/    # Company Markdown documents to index
├── frontend/             # index.html, css/style.css, js/app.js
├── vectorstore/          # Local ChromaDB persistence directory
├── .env.example          # Configuration template
└── README.md
```

## Setup

Run these commands from the project root:

```bash
python -m venv venv
```

Activate the virtual environment:

```bash
# Windows
venv\Scripts\activate

# macOS/Linux
source venv/bin/activate
```

Install dependencies and configure the environment:

```bash
pip install -r backend/requirements.txt
copy .env.example .env
```

Open `.env` and replace `your_groq_api_key_here` with your real `GROQ_API_KEY`.
Never commit `.env` or your API key.

## Ingest Company Documents

Index the Markdown files in `data/company_docs/`:

```bash
python backend/scripts/ingest.py
```

Ingestion rebuilds the Chroma collection from scratch and prints a small similarity
sanity check. Re-run it after adding, editing or removing documents.

## Run the App

Start the API from the `backend` directory so `app` is importable:

```bash
cd backend
uvicorn app.main:app --reload --port 8070
```

Useful URLs:

- Chat UI: <http://localhost:8070/>
- Health check: <http://localhost:8070/api/health>
- Interactive API docs: <http://localhost:8070/docs>
- Chat endpoint: `POST http://localhost:8070/api/chat`

## Add New Company Documents

1. Add a `.md` file to `data/company_docs/` (for example `travel_policy.md`).
2. Use clear headings and short sections; each chunk keeps its source file name.
3. Re-index the knowledge base:

```bash
python backend/scripts/ingest.py
```

4. Refresh the chat page. Adjust `TOP_K`, `RELEVANCE_THRESHOLD` or `MAX_SOURCES` in
   `.env` if results are too broad or too narrow, then restart the server.

## Change the Groq Model

Edit `GROQ_MODEL` in the project-root `.env` file:

```env
GROQ_MODEL=llama-3.3-70b-versatile
```

Restart the Uvicorn server after changing `.env`. If a configured model is retired,
list the models available to your Groq key and set `GROQ_MODEL` to a current one.

## Run Tests

The tests are fully offline and stub the model/graph boundary; no Groq call is made.

```bash
pytest backend/tests -q
```

## Troubleshooting

- **`model_not_found` from Groq:** the model name in `GROQ_MODEL` is invalid or retired.
  List the models available to your API key, update `GROQ_MODEL` in `.env`, and restart
  the server.
- **Empty or "I don't have that information..." answers:** the index may be empty or
  stale. Re-run `python backend/scripts/ingest.py`, then retry the question. If the
  answer is still missing, lower `RELEVANCE_THRESHOLD` slightly (for example to `0.30`).
- **Health badge says "Server offline":** confirm Uvicorn is running on port 8070 and
  visit <http://localhost:8070/api/health>.
- **`GROQ_API_KEY` errors at startup:** make sure `.env` exists in the project root and
  contains a non-empty key.
