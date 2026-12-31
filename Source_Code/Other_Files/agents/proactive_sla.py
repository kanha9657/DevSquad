from datetime import datetime, timezone, timedelta
from pathlib import Path
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CSV_PATH = PROJECT_ROOT / "datasets" / "mock_grievance_history.csv"
IST = timezone(timedelta(hours=5, minutes=30))
CLOSED_STATUSES = {"resolved", "closed", "rejected", "completed"}

_HISTORY_CACHE = None


def _load_history_stats():
    global _HISTORY_CACHE
    if _HISTORY_CACHE is not None:
        return _HISTORY_CACHE

    df = pd.read_csv(CSV_PATH)
    df["submission_date"] = pd.to_datetime(df["submission_date"], errors="coerce")
    df["resolution_date"] = pd.to_datetime(df["resolution_date"], errors="coerce")
    df["sla_days"] = pd.to_numeric(df["sla_days"], errors="coerce")

    resolved = df.dropna(subset=["submission_date", "resolution_date", "sla_days"]).copy()
    resolved["actual_days"] = (resolved["resolution_date"] - resolved["submission_date"]).dt.total_seconds() / 86400.0
    resolved["breached"] = resolved["actual_days"] > resolved["sla_days"]

    # Department + Category baseline
    dept_cat = {}
    for (dept_id, cat_id), grp in resolved.groupby(["department_id", "category_id"]):
        dept_cat[(str(dept_id), str(cat_id))] = {
            "avg_resolution_days": round(float(grp["actual_days"].mean()), 2),
            "breach_rate": round(float(grp["breached"].mean()), 2),
            "sample_count": int(len(grp)),
        }

    # Department bottleneck baseline
    dept_stats = {}
    for dept_id, grp in resolved.groupby("department_id"):
        dept_stats[str(dept_id)] = {
            "department_id": str(dept_id),
            "avg_resolution_days": round(float(grp["actual_days"].mean()), 2),
            "avg_sla_days": round(float(grp["sla_days"].mean()), 2),
            "breach_rate": round(float(grp["breached"].mean()), 2),
            "sample_count": int(len(grp)),
        }

    # Chronic recurrence by (locality, category)
    recurrence = {}
    for (loc, cat), grp in df.groupby(["broad_location_locality", "category"]):
        recurrence[(str(loc).strip().lower(), str(cat).strip().lower())] = int(len(grp))

    _HISTORY_CACHE = {
        "dept_cat": dept_cat,
        "dept_stats": dept_stats,
        "recurrence": recurrence,
    }
    return _HISTORY_CACHE


def _parse_dt(val):
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        return dt.replace(tzinfo=IST) if dt.tzinfo is None else dt.astimezone(IST)
    except ValueError:
        return None


def analyze_proactive_sla(complaints: list[dict]) -> dict:
    stats = _load_history_stats()
    now = datetime.now(IST)
    alerts = []
    dept_open_counts = {}

    for c in complaints:
        status = str(c.get("status") or "").strip().lower()
        if status in CLOSED_STATUSES:
            continue

        cid = str(c.get("complaint_id") or c.get("_id") or "Unknown")
        ticket_id = c.get("ticketId") or cid
        dept_id = str(c.get("responsible_department_id") or "")
        cat_id = str(c.get("agnoCategoryId") or "")
        category = str(c.get("category") or "")
        locality = str(c.get("locality") or "")
        sla_days = float(c.get("sla_days") or 5)

        submitted_dt = _parse_dt(c.get("createdAt") or c.get("submitted_at"))
        deadline_dt = _parse_dt(c.get("deadline") or c.get("sla_deadline"))

        elapsed_days = max(0.0, (now - submitted_dt).total_seconds() / 86400.0) if submitted_dt else 0.0
        remaining_days = (deadline_dt - now).total_seconds() / 86400.0 if deadline_dt else (sla_days - elapsed_days)

        hist = stats["dept_cat"].get((dept_id, cat_id), {})
        avg_days = hist.get("avg_resolution_days")
        breach_rate = hist.get("breach_rate", 0.0)
        rec_count = stats["recurrence"].get((locality.lower(), category.lower()), 0)

        reasons = []
        risk = "LOW"

        if remaining_days <= 0:
            risk = "CRITICAL"
            reasons.append(f"SLA overdue by {abs(round(remaining_days, 1))} days")
        elif remaining_days <= 2:
            risk = "HIGH"
            reasons.append(f"Only {round(remaining_days, 1)} days left before SLA deadline")

        if avg_days is not None and (elapsed_days + avg_days) > sla_days:
            if risk != "CRITICAL":
                risk = "HIGH"
            reasons.append(f"Projected {round(elapsed_days + avg_days, 1)}d > SLA {sla_days}d (hist avg {avg_days}d)")

        if breach_rate >= 0.40:
            if risk == "LOW":
                risk = "HIGH"
            reasons.append(f"Historical breach rate is {int(breach_rate * 100)}%")

        if rec_count >= 3:
            if risk == "LOW":
                risk = "MEDIUM"
            reasons.append(f"Chronic recurrence: {rec_count} similar cases in {locality or 'area'}")

        if dept_id:
            dept_open_counts[dept_id] = dept_open_counts.get(dept_id, 0) + 1

        if risk in {"HIGH", "CRITICAL"}:
            alerts.append({
                "complaint_id": cid,
                "ticketId": ticket_id,
                "department_id": dept_id or None,
                "category": category or None,
                "risk_level": risk,
                "remaining_days": round(remaining_days, 1),
                "historical_avg_days": avg_days,
                "historical_breach_rate": breach_rate,
                "recurrence_count": rec_count,
                "reasons": reasons,
            })

    # Supervisor bottleneck insights
    bottlenecks = []
    for dept_id, info in stats["dept_stats"].items():
        open_now = dept_open_counts.get(dept_id, 0)
        if info["breach_rate"] >= 0.30 or info["avg_resolution_days"] > info["avg_sla_days"] or open_now >= 5:
            bottlenecks.append({**info, "open_tickets": open_now})
    bottlenecks.sort(key=lambda x: (x["breach_rate"], x["open_tickets"]), reverse=True)

    return {
        "status": "success",
        "checked_at": now.isoformat(),
        "alert_count": len(alerts),
        "alerts": alerts,
        "bottlenecks": bottlenecks[:10],
    }