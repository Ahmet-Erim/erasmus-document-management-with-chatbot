import os
from dotenv import load_dotenv
load_dotenv()

from langchain_google_genai import GoogleGenerativeAIEmbeddings
from langchain_chroma import Chroma
from backend.rag_pipeline import retriever

def test_retriever():
    query = "katılım belgesinde ne yazmalı?"
    print(f"Sorgu: {query}")
    try:
        docs = retriever.invoke(query)
        print(f"Bulunan chunk sayısı: {len(docs)}")
        for i, doc in enumerate(docs):
            print(f"\n--- Chunk {i+1} (Metadata: {doc.metadata}) ---")
            print(doc.page_content[:300])
            if "sertifika" in doc.page_content.lower() or "katılım belgesi" in doc.page_content.lower():
                print(">>> BU CHUNK İSTENEN BİLGİYİ İÇERİYOR <<<")
    except Exception as e:
        print("Hata:", str(e))

if __name__ == "__main__":
    test_retriever()
