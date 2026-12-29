"""Week 3: Automated Ragas evaluation comparing Baseline vs. Hybrid + FlashRank."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from datasets import Dataset
from ragas import evaluate
from ragas.metrics import answer_relevancy, context_precision, faithfulness

from src.agent.graph import rag_agent


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, default=Path("data/eval_dataset.json"))
    parser.add_argument("--limit", type=int, default=30)
    args = parser.parse_args()

    items = json.loads(args.dataset.read_text(encoding="utf-8"))[: args.limit]
    questions, answers, contexts, ground_truths = [], [], [], []

    for row in items:
        state = rag_agent.invoke({"query": row["question"]})
        questions.append(row["question"])
        answers.append(state.get("answer", ""))
        contexts.append([d.text for d in state.get("documents", [])])
        ground_truths.append(row["groundTruth"])

    ds = Dataset.from_dict(
        {
            "question": questions,
            "answer": answers,
            "contexts": contexts,
            "ground_truth": ground_truths,
        }
    )
    scores = evaluate(ds, metrics=[faithfulness, answer_relevancy, context_precision])
    print("Ragas Evaluation Results:")
    print(scores)


if __name__ == "__main__":
    main()
