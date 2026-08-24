import os
from dotenv import load_dotenv

load_dotenv()
from backend.rag_pipeline import get_answer, rag_chain
from langchain_core.messages import HumanMessage

query = "Merhaba"
chat_history = []
response = rag_chain.invoke({"input": query, "chat_history": chat_history})

print("Keys:", response.keys())
if "answer" in response:
    print("Answer usage metadata:", getattr(response.get("answer"), "usage_metadata", "Not found on answer str"))
    print("Is answer a string?", isinstance(response["answer"], str))
