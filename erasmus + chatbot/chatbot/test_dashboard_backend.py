import os
import time
from dotenv import load_dotenv
load_dotenv()
from backend.rag_pipeline import get_answer

# Add a test request
chat_history = []
query = "What is the capital of France? and also tell me something interesting."
print(f"Sending query: {query}")
result = get_answer(query, chat_history)

print(f"Answer: {result['answer']}")

# Delay slightly for DB to write if needed (though it's sync)
time.sleep(1)

# Read usage summary
from backend.usage_tracker import get_usage_summary, get_usage_history
summary = get_usage_summary()
print("\n--- Usage Summary ---")
print(summary)

history = get_usage_history(limit=1)
print("\n--- Last Query Tracker ---")
if history:
    print(history[0])
else:
    print("No history found!")
