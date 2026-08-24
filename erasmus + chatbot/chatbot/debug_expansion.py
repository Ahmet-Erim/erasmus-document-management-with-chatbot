import os
from dotenv import load_dotenv
load_dotenv()
from backend.rag_pipeline import llm, vectorstore

query = "tatillerde türkiyeye gelebilir miyim?"
expansion_prompt = f"Kullanıcı şu soruyu sordu: '{query}'. Bu sorunun cevabını Erasmus kuralları, hibe kesintileri, asgari süreler veya belgeler arasında bulabilmek için 3 farklı ve kısa arama terimi (keyword/sorgu) üret. Sadece virgülle ayırarak yaz."

expanded_queries_message = llm.invoke(expansion_prompt)
expanded_text = expanded_queries_message.content
if isinstance(expanded_text, list):
    expanded_text = " ".join([block.get("text", "") for block in expanded_text if isinstance(block, dict)])

search_queries = [q.strip() for q in expanded_text.split(',')]
search_queries.append(query)
print('Search queries:', search_queries)

all_docs = []
unique_contents = set()
for q in search_queries:
    docs = vectorstore.similarity_search(q, k=4)
    for d in docs:
        if d.page_content not in unique_contents:
            unique_contents.add(d.page_content)
            all_docs.append(d)

print('Total unique docs fetched:', len(all_docs))
found = False
for d in all_docs:
    if 'kesinti' in d.page_content.lower() and 'tatil' in d.page_content.lower():
        found = True
        break
print('Found the target chunk?:', found)
