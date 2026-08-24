import os
from dotenv import load_dotenv
load_dotenv()

from backend.rag_pipeline import get_answer

def test_full_rag():
    query = "katılım belgesinde ne yazmalı?"
    print(f"Sorgu: {query}")
    try:
        result = get_answer(query, [])
        print("\n--- LLM CEVABI ---")
        print(result["answer"])
    except Exception as e:
        print("Hata:", str(e))

if __name__ == "__main__":
    test_full_rag()
