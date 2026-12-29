"""Week 4: Split-screen Streamlit UI (chat left, cited PDF source viewer right)."""

import json
import os
import httpx
import streamlit as st

API_BASE = os.getenv("API_BASE_URL", "http://localhost:8000")

st.set_page_config(page_title="Agentic Gemini RAG", layout="wide")
st.title("Agentic Multi-Modal RAG Assistant")

if "messages" not in st.session_state:
    st.session_state.messages = []
if "citations" not in st.session_state:
    st.session_state.citations = []

left, right = st.columns([3, 2], gap="large")

with left:
    st.subheader("Research Chat")
    for msg in st.session_state.messages:
        with st.chat_message(msg["role"]):
            st.markdown(msg["content"])

    if prompt := st.chat_input("Ask about reports, part numbers, or tables..."):
        st.session_state.messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)

        with st.chat_message("assistant"):
            placeholder = st.empty()
            full_text = ""
            with httpx.stream(
                "POST",
                f"{API_BASE}/api/chat",
                json={"query": prompt, "allow_web_fallback": True},
                timeout=120.0,
            ) as resp:
                for line in resp.iter_lines():
                    if not line.startswith("data: "):
                        continue
                    event = json.loads(line[6:])
                    if event["type"] == "meta":
                        st.session_state.citations = event.get("citations", [])
                    elif event["type"] == "token":
                        full_text += event["text"]
                        placeholder.markdown(full_text)
            st.session_state.messages.append({"role": "assistant", "content": full_text})

with right:
    st.subheader("Cited PDF Sources")
    if not st.session_state.citations:
        st.caption("Ask a question to inspect cited pages and confidence scores.")
    for c in st.session_state.citations:
        with st.expander(f"{c['label']} {c['filename']} · Page {c['page_number']} ({c['score']:.2f})", expanded=True):
            st.markdown(c["excerpt"])
