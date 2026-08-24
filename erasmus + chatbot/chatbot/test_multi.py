import os
from dotenv import load_dotenv
load_dotenv()

from backend.rag_pipeline import get_answer

sorular = [
    "Erasmus başvurusu için hangi belgeler gerekli?",
    "Staj hareketliliği başvurusu nasıl yapılır?",
    "Hibe miktarı ne kadar?",
    "Başvuru son tarihi ne zaman?",
]

for soru in sorular:
    print(f"\nSORU: {soru}")
    print("-" * 50)
    result = get_answer(soru)
    print(f"CEVAP: {result['answer']}")
