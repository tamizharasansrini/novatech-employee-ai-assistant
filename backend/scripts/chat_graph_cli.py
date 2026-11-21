"""Interactive CLI for the LangGraph company assistant."""

import sys
from pathlib import Path

# Allow "from app...." imports when run as: python backend/scripts/chat_graph_cli.py
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from langchain_core.messages import AIMessage, HumanMessage

from app.graph.workflow import run_graph

# Model replies may contain non-ASCII characters that cp1252 cannot print.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

MAX_HISTORY_MESSAGES = 6


def main() -> None:
    """Run a chat loop that keeps the last six messages as conversation memory."""
    chat_history: list[HumanMessage | AIMessage] = []
    print("Company Assistant (type 'exit' to quit)")

    while True:
        try:
            question = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break

        if question.lower() == "exit":
            break
        if not question:
            continue

        result = run_graph(question, chat_history)
        answer = result["answer"]
        print(f"Bot: {answer}")
        print(f"Sources: {', '.join(result['sources']) if result['sources'] else 'none'}")
        print(f"Intent: {result['intent']}")

        # Keep only the most recent question/answer pairs for the next turn.
        chat_history.extend(
            [HumanMessage(content=question), AIMessage(content=answer)]
        )
        chat_history = chat_history[-MAX_HISTORY_MESSAGES:]


if __name__ == "__main__":
    main()
