"""Unit tests for Week 1 layout-aware parser & table-preserving chunker."""

from src.ingestion.parser import chunk_page_markdown


SAMPLE_PAGE = """## 2. Fastener Torque Schedule

Tighten bolts in an alternating star pattern.

| Assembly Joint | Part Number | Torque Tolerance |
| --- | --- | --- |
| Main Manifold Flange | P/N 8842-R3 | 42.5 ± 0.8 N·m |
| Housing End-Cap (B7) | P/N 8849-B7 | 74.0 ± 1.5 N·m |

Verify housing flatness before installing SEAL-V4-VITON.
"""


def test_table_stays_intact_and_preserves_page_number() -> None:
    chunks = chunk_page_markdown(
        markdown=SAMPLE_PAGE,
        filename="HX-4000_Hydraulic_Controller_Manual.pdf",
        page_number=2,
        max_tokens=120,
        overlap_tokens=15,
    )
    assert len(chunks) >= 1
    table_chunks = [c for c in chunks if c.has_table]
    assert len(table_chunks) == 1
    assert "| Main Manifold Flange | P/N 8842-R3 | 42.5 ± 0.8 N·m |" in table_chunks[0].text
    assert "| Housing End-Cap (B7) | P/N 8849-B7 | 74.0 ± 1.5 N·m |" in table_chunks[0].text
    assert table_chunks[0].page_number == 2
    assert table_chunks[0].filename == "HX-4000_Hydraulic_Controller_Manual.pdf"


def test_large_table_is_never_split_mid_row() -> None:
    rows = "\n".join(
        f"| Part-{i:03d} | Spec value alpha beta gamma delta | {i * 1.5:.1f} N·m |"
        for i in range(1, 35)
    )
    big_md = f"## Big Table\n\n| Part | Description | Torque |\n| --- | --- | --- |\n{rows}\n"
    chunks = chunk_page_markdown(big_md, "big.pdf", page_number=4, max_tokens=120)
    table_chunks = [c for c in chunks if c.has_table]
    assert len(table_chunks) == 1
    assert "Part-001" in table_chunks[0].text
    assert "Part-034" in table_chunks[0].text
