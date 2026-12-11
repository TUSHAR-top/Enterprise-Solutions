import asyncio
import re
from datetime import datetime, timezone
from typing import AsyncGenerator, Dict, List, Optional, Tuple

from app.schemas import (
    AccountHealth,
    AgentTraceEvent,
    Citation,
    ClaimItem,
    GroundingSummary,
    RiskItem,
    SensitivityLevel,
    StructuredBrief,
)
from app.services.llm import LLMService
from app.services.rag import get_vector_store


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _token_overlap(statement: str, source_text: str) -> float:
    """Compute token overlap ratio between a claim and its cited source chunk."""
    stop = {
        "the", "and", "for", "with", "that", "this", "from", "into", "are",
        "was", "were", "will", "have", "has", "had", "been", "being", "their",
        "about", "which", "when", "where", "what", "ahead", "across",
    }
    s_tokens = {
        t for t in re.findall(r"[a-z0-9.]+", statement.lower()) if len(t) > 2 and t not in stop
    }
    src_tokens = {
        t for t in re.findall(r"[a-z0-9.]+", source_text.lower()) if len(t) > 2 and t not in stop
    }
    if not s_tokens:
        return 0.0
    return len(s_tokens & src_tokens) / len(s_tokens)


class MultiAgentOrchestrator:
    """
    Three-stage autonomous briefing pipeline:
      1. Researcher Agent (RAG retrieval)
      2. Synthesizer Agent (Structured JSON generation)
      3. Guardrail / Reviewer Agent (Claim grounding & inline citation verification)
    """

    def __init__(self, provider_override: Optional[str] = None) -> None:
        self.llm = LLMService(provider_override=provider_override)
        self.vector_store = get_vector_store()

    async def stream_pipeline(
        self,
        client_name: str,
        topic: str,
    ) -> AsyncGenerator[Tuple[AgentTraceEvent, Optional[Dict]], None]:
        """
        Yields (AgentTraceEvent, final_payload_or_None).
        The final yield carries the complete StructuredBrief, Citations, and Trace.
        """
        trace: List[AgentTraceEvent] = []
        step = 0

        def make_event(
            agent: str,
            status: str,
            message: str,
            details: Optional[Dict] = None,
        ) -> AgentTraceEvent:
            nonlocal step
            step += 1
            ev = AgentTraceEvent(
                step=step,
                agent=agent,
                status=status,
                message=message,
                timestamp=_now_iso(),
                details=details,
            )
            trace.append(ev)
            return ev

        # ------------------------------------------------------------------
        # STAGE 1: Researcher Agent
        # ------------------------------------------------------------------
        yield (
            make_event(
                "Researcher Agent",
                "started",
                f"Querying local vector store for '{client_name}' on topic '{topic}'...",
            ),
            None,
        )
        await asyncio.sleep(0.15)

        query = f"{client_name} {topic} revenue risks opportunities next steps health"
        chunks = self.vector_store.query(
            query_text=query,
            client_name=client_name,
            top_k=8,
            include_confidential=True,
        )

        citations: List[Citation] = []
        citations_map: Dict[str, Dict] = {}
        unique_docs = set()

        for idx, ch in enumerate(chunks, start=1):
            cid = f"C{idx}"
            unique_docs.add(ch["filename"])
            cit = Citation(
                citation_id=cid,
                document_name=ch["filename"],
                chunk_id=ch["chunk_id"],
                sensitivity=ch["sensitivity"],
                excerpt=ch["text"],
                relevance_score=ch["score"],
            )
            citations.append(cit)
            citations_map[cid] = {
                "document_name": ch["filename"],
                "chunk_id": ch["chunk_id"],
                "sensitivity": ch["sensitivity"],
                "excerpt": ch["text"],
            }

        yield (
            make_event(
                "Researcher Agent",
                "completed" if chunks else "warning",
                f"Retrieved {len(chunks)} relevant chunks across {len(unique_docs)} document(s).",
                details={"documents": sorted(unique_docs), "chunk_count": len(chunks)},
            ),
            None,
        )

        # ------------------------------------------------------------------
        # STAGE 2: Synthesizer Agent
        # ------------------------------------------------------------------
        effective_provider = self.llm.resolve_effective_provider()
        yield (
            make_event(
                "Synthesizer Agent",
                "started",
                f"Synthesizing structured 5-section executive brief using '{effective_provider}' provider...",
            ),
            None,
        )
        await asyncio.sleep(0.2)

        raw_brief = await self.llm.synthesize_brief_json(
            client_name=client_name,
            topic=topic,
            chunks=chunks,
            citations_map=citations_map,
        )

        yield (
            make_event(
                "Synthesizer Agent",
                "completed",
                "Generated structured JSON brief (Executive Summary, Account Health, Key Risks, Opportunities, Next Steps).",
            ),
            None,
        )

        # ------------------------------------------------------------------
        # STAGE 3: Guardrail / Reviewer Agent
        # ------------------------------------------------------------------
        yield (
            make_event(
                "Guardrail / Reviewer Agent",
                "started",
                "Auditing every generated claim against retrieved source chunks and validating citations...",
            ),
            None,
        )
        await asyncio.sleep(0.15)

        structured_brief = self._verify_and_ground(
            client_name=client_name,
            topic=topic,
            raw=raw_brief,
            citations_map=citations_map,
        )

        gs = structured_brief.grounding_summary
        yield (
            make_event(
                "Guardrail / Reviewer Agent",
                "completed" if gs.flagged_claims == 0 else "warning",
                f"Verification complete: {gs.grounded_claims}/{gs.total_claims} claims grounded "
                f"(Score: {int(gs.grounding_score * 100)}%). Verdict: {gs.reviewer_verdict}",
                details=gs.model_dump(),
            ),
            {
                "brief": structured_brief,
                "citations": citations,
                "trace": trace,
                "provider_used": effective_provider,
            },
        )

    def _verify_claim(
        self,
        statement: str,
        claimed_cids: List[str],
        citations_map: Dict[str, Dict],
    ) -> Tuple[List[str], bool, Optional[str]]:
        """Validate citations and check lexical grounding against retrieved chunks."""
        valid_cids = [c for c in claimed_cids if c in citations_map]

        if not citations_map:
            return [], False, "Flagged: No source documents available in vector store."

        # Check overlap with cited chunks
        best_score = 0.0
        for cid in valid_cids:
            score = _token_overlap(statement, citations_map[cid]["excerpt"])
            best_score = max(best_score, score)

        # If no valid citation or weak overlap, search all retrieved chunks for best match
        if not valid_cids or best_score < 0.18:
            best_cid = None
            best_alt = 0.0
            for cid, info in citations_map.items():
                sc = _token_overlap(statement, info["excerpt"])
                if sc > best_alt:
                    best_alt = sc
                    best_cid = cid
            if best_cid and best_alt >= 0.20:
                if best_cid not in valid_cids:
                    valid_cids.append(best_cid)
                best_score = best_alt

        if valid_cids and best_score >= 0.15:
            return valid_cids, True, None

        return (
            valid_cids,
            False,
            "Flagged: Statement lacks sufficient direct grounding in retrieved chunks.",
        )

    def _verify_and_ground(
        self,
        client_name: str,
        topic: str,
        raw: Dict,
        citations_map: Dict[str, Dict],
    ) -> StructuredBrief:
        total_claims = 0
        grounded_claims = 0

        def process_claims(items: List[Dict]) -> List[ClaimItem]:
            nonlocal total_claims, grounded_claims
            out: List[ClaimItem] = []
            for item in items or []:
                stmt = str(item.get("statement", "")).strip()
                if not stmt:
                    continue
                total_claims += 1
                cids, ok, note = self._verify_claim(
                    stmt, item.get("citations", []), citations_map
                )
                if ok:
                    grounded_claims += 1
                out.append(
                    ClaimItem(
                        statement=stmt,
                        citations=cids,
                        grounded=ok,
                        review_note=note,
                    )
                )
            return out

        exec_summary = process_claims(raw.get("executive_summary", []))
        health_raw = raw.get("account_health", {}) or {}
        health_metrics = process_claims(health_raw.get("metrics", []))
        opportunities = process_claims(raw.get("strategic_opportunities", []))
        next_steps = process_claims(raw.get("recommended_next_steps", []))

        risks_out: List[RiskItem] = []
        for r in raw.get("key_risks", []) or []:
            desc = str(r.get("description", "")).strip()
            if not desc:
                continue
            total_claims += 1
            cids, ok, _ = self._verify_claim(desc, r.get("citations", []), citations_map)
            if ok:
                grounded_claims += 1
            # Inherit Confidential sensitivity if any cited chunk is Confidential
            sens_str = str(r.get("sensitivity", "Internal"))
            for cid in cids:
                if citations_map[cid]["sensitivity"] == "Confidential":
                    sens_str = "Confidential"
            try:
                sens_enum = SensitivityLevel(sens_str)
            except ValueError:
                sens_enum = SensitivityLevel.INTERNAL

            risks_out.append(
                RiskItem(
                    title=str(r.get("title", "Identified Risk")),
                    severity=str(r.get("severity", "MEDIUM")).upper(),
                    sensitivity=sens_enum,
                    description=desc,
                    mitigation=str(r.get("mitigation", "Monitor and review with account lead.")),
                    citations=cids,
                    grounded=ok,
                    redacted=False,
                )
            )

        flagged = total_claims - grounded_claims
        score = round(grounded_claims / total_claims, 2) if total_claims > 0 else 0.0
        if total_claims == 0:
            verdict = "No Claims Generated"
        elif flagged == 0:
            verdict = "Verified & Fully Grounded"
        elif score >= 0.7:
            verdict = "Mostly Grounded (Review Flagged Items)"
        else:
            verdict = "Low Grounding — Manual Verification Required"

        return StructuredBrief(
            client_name=client_name,
            topic=topic,
            executive_summary=exec_summary,
            account_health=AccountHealth(
                overall_rating=str(health_raw.get("overall_rating", "Amber")),
                summary=str(health_raw.get("summary", "")),
                metrics=health_metrics,
            ),
            key_risks=risks_out,
            strategic_opportunities=opportunities,
            recommended_next_steps=next_steps,
            grounding_summary=GroundingSummary(
                total_claims=total_claims,
                grounded_claims=grounded_claims,
                flagged_claims=flagged,
                grounding_score=score,
                reviewer_verdict=verdict,
            ),
        )
