import json
import logging
import os
from typing import Any

from agno.agent import Agent
from agno.models.groq import Groq

logger = logging.getLogger(__name__)


# ==========================================
# DEPARTMENT COORDINATION AGENT
# ==========================================

department_coordination_agent = Agent(
    name="Department Coordination Agent",

model=Groq(
    id=os.getenv("GROQ_DEPT_COORD_MODEL", "qwen/qwen3.8-27b"),
    timeout=int(os.getenv("GROQ_DEPT_COORD_TIMEOUT", "25")),
    max_retries=0,
    max_tokens=int(os.getenv("GROQ_DEPT_COORD_MAX_TOKENS", "600")),
),

    instructions=[
        """
        You are a Department Coordination Agent
        for a Government Grievance Redressal System.

        Your responsibility is to analyse citizen complaints
        and divide them into multiple department tasks.

        RULES:

        1. Identify every department involved in the complaint.

        2. Create separate tasks for each department.

        3. Each task must have:
           - task_id
           - department
           - task_title
           - description
           - dependency
           - status
           - priority

        4. Identify task dependencies.

        5. Independent tasks should have status READY.

        6. Tasks waiting for another task should have status BLOCKED.

        7. A task should become READY when all its dependencies
           are completed. The backend will enforce this rule.

        8. Do not create unnecessary departments.

        9. Do not invent departments that are not required.

        10. Return ONLY valid JSON.

        OUTPUT FORMAT:

        {
          "multiple_departments": true,
          "departments": [
            "Water Supply",
            "Electricity",
            "Road Department"
          ],
          "tasks": [
            {
              "task_id": "TASK-001",
              "department": "Water Supply",
              "task_title": "Repair burst pipeline",
              "description": "Repair the damaged water pipeline.",
              "dependency": [],
              "status": "READY",
              "priority": "HIGH"
            },
            {
              "task_id": "TASK-002",
              "department": "Electricity",
              "task_title": "Inspect damaged streetlight",
              "description": "Inspect and repair the streetlight.",
              "dependency": [],
              "status": "READY",
              "priority": "MEDIUM"
            },
            {
              "task_id": "TASK-003",
              "department": "Road Department",
              "task_title": "Repair damaged road",
              "description": "Repair the road damaged by water leakage.",
              "dependency": ["TASK-001"],
              "status": "BLOCKED",
              "priority": "HIGH"
            }
          ]
        }
        """
    ],

    markdown=False
)


# ==========================================
# RUN DEPARTMENT COORDINATION AGENT
# ==========================================

def run_department_coordination(
    complaint: str
) -> dict[str, Any]:

    try:

        if not complaint or not complaint.strip():
            raise ValueError("Complaint description is empty.")

        logger.info(
            "[DEPARTMENT AGENT] Starting coordination..."
        )

        response = department_coordination_agent.run(
            f"""
            Analyse this citizen complaint:

            {complaint}

            Identify departments, create tasks,
            and identify task dependencies.

            Return valid JSON only.
            """
        )

        result = response.content

        if isinstance(result, dict):
            data = result
        else:
            data = json.loads(result)

        # Validate output
        if not isinstance(data.get("tasks"), list):
            raise ValueError("Invalid tasks returned by AI.")

        if not data["tasks"]:
            raise ValueError("No department tasks generated.")

        # Validate task information
        task_ids = set()

        for task in data["tasks"]:

            required_fields = [
                "task_id",
                "department",
                "task_title",
                "description",
                "dependency",
                "status",
                "priority"
            ]

            for field in required_fields:
                if field not in task:
                    raise ValueError(
                        f"Missing field: {field}"
                    )

            if task["task_id"] in task_ids:
                raise ValueError("Duplicate task ID.")

            task_ids.add(task["task_id"])

        # Validate dependencies
        for task in data["tasks"]:

            for dependency in task["dependency"]:

                if dependency not in task_ids:
                    raise ValueError(
                        f"Unknown dependency: {dependency}"
                    )

                if dependency == task["task_id"]:
                    raise ValueError(
                        "Task cannot depend on itself."
                    )

        logger.info(
            "[DEPARTMENT AGENT] Coordination completed."
        )

        return data

    except Exception as error:

        logger.exception(
            "[DEPARTMENT AGENT] Failed: %s",
            error
        )

        raise