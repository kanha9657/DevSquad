from dotenv import load_dotenv
import os

# Load environment variables
load_dotenv()

# Check API key
if not os.getenv("GROQ_API_KEY"):
    raise RuntimeError(
        "GROQ_API_KEY missing. Check ai-service/.env"
    )

from agents.department_coordination_agent import (
    run_department_coordination
)

complaint = """
A large water pipeline has burst in our colony.
Water is leaking continuously and has damaged the nearby road.
The streetlight near the pipeline is also damaged.
Please coordinate Water Supply, Road Department
and Electricity Department.
"""

try:
    result = run_department_coordination(complaint)

    print("\n========== DEPARTMENT AGENT RESULT ==========")

    print(result)

except Exception as error:
    print("\nAgent execution failed:")
    print(error)