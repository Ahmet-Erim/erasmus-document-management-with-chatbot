import os
from dotenv import load_dotenv
load_dotenv()

from langchain_google_genai import ChatGoogleGenerativeAI

# Bağlamdan bilgi çıkarma testi - RAG senaryosu
CONTEXT = """
Yurt dışı seyahat sigortası başvurusu için aşağıdaki belgeler gerekmektedir:
- Pasaport fotokopisi (geçerlilik süresi en az 6 ay)
- Uçuş bileti veya rezervasyon belgesi
- Vize (gerekli ülkeler için)
- Banka hesap dökümü (son 3 aylık)
- Seyahat programı belgesi
"""

TEST_PROMPT = f"""Aşağıdaki bağlam bilgisine dayanarak soruyu yanıtla:

BAĞLAM: {CONTEXT}

SORU: Hangi belgeler gereklidir? Kısaca listele."""

models = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]

for model_name in models:
    print(f"\n{'='*55}")
    print(f"Model: {model_name}")
    print('='*55)
    try:
        llm = ChatGoogleGenerativeAI(model=model_name, temperature=0, max_output_tokens=300)
        r = llm.invoke(TEST_PROMPT)
        print("CEVAP:", r.content)
        print(f"TOKENLAR: input={r.usage_metadata.get('input_tokens',0)}, output={r.usage_metadata.get('output_tokens',0)}")
    except Exception as e:
        print(f"HATA: {e}")
