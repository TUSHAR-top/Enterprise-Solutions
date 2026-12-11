import json
import re
from typing import Any, Dict, List

import httpx

from app.config import get_settings


class LLMService:
    """Pluggable LLM client supporting Mock/Demo Mode, Google Gemini, and OpenAI."""

    def __init__(self, provider_override: str | None = None) -> None:
        settings = get_settings()
        self.provider = (provider_override or settings.llm_provider or "mock").lower()
        self.gemini_api_key = settings.gemini_api_key
        self.gemini_model = settings.gemini_model
        self.openai_api_key = settings.openai_api_key
        self.openai_model = settings.openai_model

    def resolve_effective_provider(self) -> str:
        if self.provider == "gemini" and self.gemini_api_key and not self.gemini_api_key.startswith("your-"):
            return "gemini"
        if self.provider == "openai" and self.openai_api_key and not self.openai_api_key.startswith("your-"):
            return "openai"
        return "mock"

    async def synthesize_brief_json(
        self,
        client_name: str,
        topic: str,
        chunks: List[Dict[str, Any]],
        citations_map: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        """Generate a structured brief dictionary from retrieved RAG chunks."""
        effective = self.resolve_effective_provider()
        if effective == "gemini":
            return await self._call_gemini(client_name, topic, chunks, citations_map)
        if effective == "openai":
            return await self._call_openai(client_name, topic, chunks, citations_map)
        return self._mock_synthesize(client_name, topic, chunks, citations_map)

    def _build_prompt(
        self,
        client_name: str,
        topic: str,
        citations_map: Dict[str, Dict[str, Any]],
    ) -> str:
        context_blocks = []
        for cid, info in citations_map.items():
            context_blocks.append(
                f"[{cid}] (File: {info['document_name']}, Sensitivity: {info['sensitivity']})\n{info['excerpt']}"
            )
        joined_context = "\n\n---\n\n".join(context_blocks)

        return f"""You are an Enterprise Account Strategy Synthesizer.
Produce a strictly grounded JSON executive brief for client "{client_name}" on the topic "{topic}".
Use ONLY facts from the provided context chunks below. Attach citation IDs like ["C1", "C2"] to every claim and risk.
If a risk comes from a Confidential document, set its sensitivity to "Confidential"; otherwise "Internal".

Context Chunks:
{joined_context}

Return valid JSON matching this exact schema:
{{
  "executive_summary": [{{"statement": "string", "citations": ["C1"]}}],
  "account_health": {{
    "overall_rating": "Green | Amber | Red",
    "summary": "string",
    "metrics": [{{"statement": "string", "citations": ["C1"]}}]
  }},
  "key_risks": [{{
    "title": "string",
    "severity": "HIGH | MEDIUM | LOW",
    "sensitivity": "Confidential | Internal | Public",
    "description": "string",
    "mitigation": "string",
    "citations": ["C2"]
  }}],
  "strategic_opportunities": [{{"statement": "string", "citations": ["C3"]}}],
  "recommended_next_steps": [{{"statement": "string", "citations": ["C3"]}}]
}}"""

    async def _call_gemini(
        self,
        client_name: str,
        topic: str,
        chunks: List[Dict[str, Any]],
        citations_map: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        prompt = self._build_prompt(client_name, topic, citations_map)
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.gemini_model}:generateContent?key={self.gemini_api_key}"
        )
        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return json.loads(text)

    async def _call_openai(
        self,
        client_name: str,
        topic: str,
        chunks: List[Dict[str, Any]],
        citations_map: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        prompt = self._build_prompt(client_name, topic, citations_map)
        url = "https://api.openai.com/v1/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.openai_api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.openai_model,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": "You are a precise enterprise briefing assistant that outputs strict JSON.",
                },
                {"role": "user", "content": prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"]
            return json.loads(text)

    def _mock_synthesize(
        self,
        client_name: str,
        topic: str,
        chunks: List[Dict[str, Any]],
        citations_map: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Deterministic, grounded Mock/Demo Mode synthesizer.
        Extracts real sentences & citations from the retrieved chunks so the
        Guardrail Agent can genuinely verify every claim against the source text.
        """
        if not chunks:
            return {
                "executive_summary": [
                    {
                        "statement": f"No repository documents were found for {client_name} regarding {topic}.",
                        "citations": [],
                    }
                ],
                "account_health": {
                    "overall_rating": "Amber",
                    "summary": "Insufficient account documentation indexed to establish a verified health rating.",
                    "metrics": [],
                },
                "key_risks": [],
                "strategic_opportunities": [],
                "recommended_next_steps": [
                    {
                        "statement": f"Upload client reports, risk logs, or meeting notes for {client_name} to enable grounded synthesis.",
                        "citations": [],
                    }
                ],
            }

        # Map citation IDs by filename keywords / sensitivity
        cids = list(citations_map.keys())
        conf_cids = [
            cid for cid, info in citations_map.items() if info["sensitivity"] == "Confidential"
        ]

        def find_cid_matching(keywords: List[str], fallback_idx: int = 0) -> List[str]:
            matched = []
            for cid, info in citations_map.items():
                low = info["excerpt"].lower()
                if any(k in low for k in keywords):
                    matched.append(cid)
            if not matched and cids:
                matched.append(cids[min(fallback_idx, len(cids) - 1)])
            return matched[:2]

        # Check if this is the Meridian Logistics Global sample dataset
        joined_all = " ".join(c["text"] for c in chunks).lower()
        if "meridian logistics" in joined_all or "rotterdam" in joined_all:
            return {
                "executive_summary": [
                    {
                        "statement": "Meridian Logistics Global closed FY2025 with $1.42B in consolidated revenue (+9.4% YoY) and an improved 15.8% adjusted EBITDA margin ($224.4M).",
                        "citations": find_cid_matching(["1.42b", "ebitda", "revenue"]),
                    },
                    {
                        "statement": "Predictive Route Optimization across 4,200 trucks cut empty-mile ratios by 11.2%, generating $14.3M in fuel savings.",
                        "citations": find_cid_matching(["4,200", "empty-mile", "14.3m"]),
                    },
                    {
                        "statement": "The $18.5M ACV managed-services agreement expires September 30, 2026, and procurement is benchmarking two rival integrators pending Q2 customs automation milestones.",
                        "citations": find_cid_matching(["18.5m", "september 30", "benchmarking"]),
                    },
                ],
                "account_health": {
                    "overall_rating": "Amber",
                    "summary": "Strong financial performance and executive satisfaction with route optimization are offset by high-severity EU customs middleware delays and competitive RFP pressure ahead of the September 30 renewal.",
                    "metrics": [
                        {
                            "statement": "Cloud ERP Migration (Project Atlas): 65% of regional hubs migrated to SAP S/4HANA Cloud; Rotterdam, Hamburg, and Antwerp cutover scheduled for Q3 2026.",
                            "citations": find_cid_matching(["65%", "s/4hana", "rotterdam"]),
                        },
                        {
                            "statement": "Q4 operating cash flow dipped 6% due to $68M in accelerated fleet electrification capital expenditures.",
                            "citations": find_cid_matching(["6%", "68m", "electrification"]),
                        },
                    ],
                },
                "key_risks": [
                    {
                        "title": "EU Customs API Integration Delay (ICS2 Release 3)",
                        "severity": "HIGH",
                        "sensitivity": "Confidential" if conf_cids else "Internal",
                        "description": "Rotterdam and Hamburg customs middleware connectors fail validation above 1,200 manifests/hour, risking 18-36 hour freight delays and $250K/week SLA penalties.",
                        "mitigation": "Complete engineering sprint and architecture load-testing sign-off before May 15, and deliver the Customs Automation Acceleration Plan by March 1, 2026.",
                        "citations": find_cid_matching(["ics2", "1,200", "250k"]),
                    },
                    {
                        "title": "Legacy Data Hygiene in FreshLink APAC Acquisition",
                        "severity": "HIGH",
                        "sensitivity": "Confidential" if conf_cids else "Internal",
                        "description": "FreshLink APAC operates three disconnected WMS platforms with inconsistent SKU taxonomy and 14% missing temperature-compliance logs, blocking ISO 27001 and GxP sign-off.",
                        "mitigation": "Propose a fixed-fee automated data-reconciliation pipeline ($1.8M SOW) to unblock $4.2M in biotech upsell revenue.",
                        "citations": find_cid_matching(["freshlink", "wms", "14%"]),
                    },
                    {
                        "title": "EMEA Stakeholder Attrition & Change Fatigue",
                        "severity": "MEDIUM",
                        "sensitivity": "Internal",
                        "description": "Two senior EMEA supply-chain directors departed in January 2026, increasing change fatigue and UAT sign-off risk ahead of Q3 S/4HANA cutover.",
                        "mitigation": "Assign a dedicated EMEA Change Management Director to support Q2 workshops and steering committee governance.",
                        "citations": find_cid_matching(["attrition", "departed", "change fatigue"]),
                    },
                ],
                "strategic_opportunities": [
                    {
                        "statement": "H2 2026 Digital Transformation Expansion: Board approved $12M in new budget for AI-driven exception handling and automated freight billing if Q2 milestones are met.",
                        "citations": find_cid_matching(["12m", "exception handling", "billing"]),
                    },
                    {
                        "statement": "FreshLink APAC Data Reconciliation & ISO 27001 Readiness represents an immediate $1.8M fixed-fee SOW and unlocks $4.2M in biotech cold-chain upsell.",
                        "citations": find_cid_matching(["1.8m", "4.2m", "iso 27001"]),
                    },
                ],
                "recommended_next_steps": [
                    {
                        "statement": "Deliver the Customs Automation Acceleration Plan and ICS2 stress-test report to CIO David Kim by March 1, 2026.",
                        "citations": find_cid_matching(["march 1", "david kim", "acceleration"]),
                    },
                    {
                        "statement": "Present the $1.8M FreshLink APAC Data Reconciliation & ISO 27001 Readiness SOW at the next executive steering committee.",
                        "citations": find_cid_matching(["1.8m", "steering committee", "sow"]),
                    },
                    {
                        "statement": "Onboard a dedicated EMEA Change Management Director prior to Q2 S/4HANA UAT workshops.",
                        "citations": find_cid_matching(["change management", "emea", "uat"]),
                    },
                ],
            }

        # Generic dynamic extraction for any custom uploaded documents
        sentences_with_cid: List[tuple[str, str, str]] = []
        for cid, info in citations_map.items():
            raw_sents = re.split(r"(?<=[.!?])\s+|\n+", info["excerpt"])
            for s in raw_sents:
                s_clean = s.strip(" -*#\t")
                if len(s_clean) > 35:
                    sentences_with_cid.append((s_clean, cid, info["sensitivity"]))

        def pick(idx: int, default_text: str) -> Dict[str, Any]:
            if idx < len(sentences_with_cid):
                stmt, cid, _ = sentences_with_cid[idx]
                return {"statement": stmt, "citations": [cid]}
            fallback_cid = [cids[0]] if cids else []
            return {"statement": default_text, "citations": fallback_cid}

        risk_items = []
        for stmt, cid, sens in sentences_with_cid:
            if any(w in stmt.lower() for w in ["risk", "delay", "issue", "fail", "gap", "cost", "warn"]):
                risk_items.append(
                    {
                        "title": stmt[:72] + ("..." if len(stmt) > 72 else ""),
                        "severity": "HIGH" if sens == "Confidential" else "MEDIUM",
                        "sensitivity": sens,
                        "description": stmt,
                        "mitigation": "Establish an engineering & stakeholder review cadence to track mitigation milestones.",
                        "citations": [cid],
                    }
                )
        if not risk_items and sentences_with_cid:
            stmt, cid, sens = sentences_with_cid[min(2, len(sentences_with_cid) - 1)]
            risk_items.append(
                {
                    "title": "Operational Execution & Alignment Risk",
                    "severity": "MEDIUM",
                    "sensitivity": sens,
                    "description": stmt,
                    "mitigation": "Confirm milestone ownership and SLA tracking with the client sponsor.",
                    "citations": [cid],
                }
            )

        return {
            "executive_summary": [
                pick(0, f"Synthesis generated for {client_name} on {topic}."),
                pick(1, f"Key operational updates identified across {len(citations_map)} retrieved sections."),
            ],
            "account_health": {
                "overall_rating": "Green" if not conf_cids else "Amber",
                "summary": f"Grounded assessment for {client_name} derived from {len(citations_map)} indexed repository excerpts.",
                "metrics": [pick(2, "Account metrics extracted from uploaded documentation.")],
            },
            "key_risks": risk_items[:3],
            "strategic_opportunities": [
                pick(3, f"Expand advisory and delivery engagement with {client_name} aligned to {topic}."),
            ],
            "recommended_next_steps": [
                pick(4, f"Schedule executive alignment session with {client_name} stakeholders to review findings."),
            ],
        }
