"""Tracks whether the knowledge base is being indexed in the background."""

import threading

_indexing = threading.Event()


def set_indexing(active: bool) -> None:
    """Mark the initial indexing as running or finished."""
    if active:
        _indexing.set()
    else:
        _indexing.clear()


def is_indexing() -> bool:
    """Return whether the initial indexing is still running."""
    return _indexing.is_set()
