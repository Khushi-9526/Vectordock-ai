"""Integration tests for LangGraph routing and refusal guardrails."""

from src.agent.graph import _route_after_grade


def test_routes_relevant_to_generate() -> None:
    assert _route_after_grade({"route": "documents"}) == "generate"


def test_routes_missing_public_info_to_web_search() -> None:
    assert _route_after_grade({"route": "web_search"}) == "web_search"


def test_routes_unsupported_private_query_to_refuse() -> None:
    assert _route_after_grade({"route": "refuse"}) == "refuse"
    assert _route_after_grade({}) == "refuse"
