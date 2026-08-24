import os
import pymupdf4llm
from langchain_text_splitters import MarkdownHeaderTextSplitter

pdf_path = "c:/Users/crest/OneDrive/Desktop/chatbot/docs/2025_2026_bahar_donemi_erasmus_personel_egitim_alma_hareketliligi_01_05.pdf"

print(f"Reading PDF: {pdf_path}")
try:
    md_text = pymupdf4llm.to_markdown(pdf_path)
    print(f"Markdown extracted successfully. Length: {len(md_text)} chars")
    
    headers_to_split_on = [
        ("#", "Header 1"),
        ("##", "Header 2"),
        ("###", "Header 3"),
    ]
    markdown_splitter = MarkdownHeaderTextSplitter(headers_to_split_on=headers_to_split_on)
    chunks = markdown_splitter.split_text(md_text)
    
    print(f"Total Chunks Generated: {len(chunks)}")
    
    with open("c:/Users/crest/OneDrive/Desktop/chatbot/test_output.md", "w", encoding="utf-8") as f:
        f.write(md_text)
    print("Saved to test_output.md")
except Exception as e:
    print("Error:", str(e))
