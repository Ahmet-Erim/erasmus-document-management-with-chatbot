import os
from dotenv import load_dotenv
load_dotenv()
from backend.rag_pipeline import llm

query = "tatillerde türkiyeye gelebilir miyim?"
expansion_prompt = f"Kullanıcı şu soruyu sordu: '{query}'. Bu sorunun cevabının resmi bir Erasmus yönetmeliğinde hangi bürokratik terimlerle veya resmi başlıklarla geçebileceğini düşün. Soruyu resmi belge diline uygun 3 farklı ve kısa arama terimine (keyword) çevir. Sadece virgülle ayırarak yaz."

expanded_queries_message = llm.invoke(expansion_prompt)
expanded_text = expanded_queries_message.content
if isinstance(expanded_text, list):
    expanded_text = " ".join([block.get("text", "") for block in expanded_text if isinstance(block, dict)])

print("Generated Queries:", expanded_text)
