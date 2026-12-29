"""Stage 3d: Compiled LangGraph workflow with retrieve -> grade -> route -> generate."""

from __future__ import annotations

from langgraph.graph import END, START, StateGraph

from src.agent.nodes import (
    generate_node,
    grade_relevance_node,
    refuse_node,
    retrieve_node,
    web_search_node,
)
from src.agent.state import AgentState


def _route_after_grade(state: AgentState) -> str:
    route = state.get("route", "refuse")
    if route == "documents":
        return "generate"
    if route == "web_search":
        return "web_search"
    return "refuse"


def build_rag_graph():
    workflow = StateGraph(AgentState)
    workflow.add_node("retrieve", retrieve_node)
    workflow.add_node("grade_relevance", grade_relevance_node)
    workflow.add_node("generate", generate_node)
    workflow.add_node("web_search", web_search_node)
    workflow.add_node("refuse", refuse_node)

    workflow.add_edge(START, "retrieve")
    workflow.add_edge("retrieve", "grade_relevance")
    workflow.add_conditional_edges(
        "grade_relevance",
        _route_after_grade,
        {
            "generate": "generate",
            "web_search": "web_search",
            "refuse": "refuse",
        },
    )
    workflow.add_edge("generate", END)
    workflow.add_edge("web_search", END)
    workflow.add_edge("refuse", END)
    return workflow.compile()


rag_agent = build_rag_graph()
