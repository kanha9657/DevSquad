from typing import List
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/hotspot", tags=["Hotspot Detection"])


class ClusterComplaint(BaseModel):
    ticket_id: str
    description: str
    created_at: str


class HotspotAnalysisRequest(BaseModel):
    category: str
    location_label: str
    complaints: List[ClusterComplaint]


@router.post("/analyze-root-cause")
def analyze_root_cause(payload: HotspotAnalysisRequest):
    """Analyze a cluster of recurring complaints to infer a likely root cause."""
    count = len(payload.complaints)
    combined_text = " | ".join(c.description for c in payload.complaints)

    # Lightweight keyword heuristic (swap this block with your Agno/Groq agent call if needed)
    lower = combined_text.lower()
    if any(word in lower for word in ("rain", "waterlog", "drain", "flood", "monsoon")):
        root_cause = "Likely poor surface drainage or waterlogging weakening the infrastructure."
        preventive_action = (
            "Clear stormwater drains and inspect sub-surface pipe integrity before patching."
        )
    elif any(word in lower for word in ("pipe", "leak", "burst", "sewage")):
        root_cause = "Recurring pipeline joint failure or aged water supply line."
        preventive_action = (
            "Schedule a full line pressure test and replace the affected segment."
        )
    elif any(word in lower for word in ("cable", "wire", "light", "power", "pole", "spark")):
        root_cause = "Likely repeated electrical overload or moisture ingress in junction boxes."
        preventive_action = (
            "Audit feeder load and waterproof the local distribution box."
        )
    elif any(word in lower for word in ("garbage", "waste", "dump", "trash", "bin")):
        root_cause = "Insufficient collection frequency or undersized waste bins for local volume."
        preventive_action = (
            "Add an extra daily pickup slot and deploy higher-capacity covered bins."
        )
    else:
        root_cause = (
            f"Recurring {payload.category} issue indicating an underlying systemic defect "
            "rather than a one-off fault."
        )
        preventive_action = (
            "Dispatch a joint engineering inspection to resolve the root defect permanently."
        )

    return {
        "is_hotspot": count >= 3,
        "complaint_count": count,
        "category": payload.category,
        "location": payload.location_label,
        "possible_root_cause": root_cause,
        "recommended_preventive_action": preventive_action,
    }