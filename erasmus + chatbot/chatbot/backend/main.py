import shutil
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from langchain_core.messages import HumanMessage, AIMessage
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

# dotenv ile .env dosyasındaki değişkenleri sisteme yükle (Örn: GOOGLE_API_KEY)
load_dotenv()

# RAG modüllerimizi içe aktarıyoruz
from backend.document_processor import process_documents, save_processed_files, DOCS_DIR
from backend.rag_pipeline import get_answer, add_documents_to_db, delete_documents_by_source

# Rate Limiter: IP adresine göre istek sayısını sınırlandır
limiter = Limiter(key_func=get_remote_address)

app = FastAPI(title="RAG Chatbot API")

# Rate limit aşıldığında döneceği özel hata mesajını Turkce yap
@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={"detail": f"Çok fazla istek gönderdiniz. Lütfen biraz bekleyin ve tekrar deneyin. ({exc.detail})"}
    )

app.state.limiter = limiter

from fastapi.staticfiles import StaticFiles

# CORS (Cross-Origin Resource Sharing) Ayarları
# Frontend widget'ımız web sitesi üzerinde farklı bir domainden çalışacağı için
# tarayıcıların uyguladığı güvenlik kısıtlamalarını esnetmemiz gerekiyor.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Şimdilik tüm kaynaklara (origin) izin veriyoruz. (Prod'da sınırlandırılmalı)
    allow_credentials=True,
    allow_methods=["*"],  # Tüm HTTP metodlarına (GET, POST vb.) izin ver
    allow_headers=["*"],  # Tüm başlıklara (headers) izin ver
)

# Frontend dosyalarını (HTML, CSS, JS) sunucu üzerinden statik olarak yayınla
import os
from pathlib import Path
frontend_path = Path(__file__).parent.parent / "frontend"
if frontend_path.exists():
    app.mount("/dashboard", StaticFiles(directory=str(frontend_path), html=True), name="frontend")


# 1. Pydantic Modeli: Gelen sohbet isteklerinin (Chat Request) formatını doğruluyoruz.
class ChatRequest(BaseModel):
    query: str
    # chat_history isteğe bağlıdır, varsayılan olarak boş listedir. Dict formatında bekleriz.
    chat_history: Optional[List[dict]] = []
    # session_id: Tarayıcı oturum kimliği (memory için)
    session_id: Optional[str] = ""

@app.get("/")
def read_root():
    return {"message": "RAG Chatbot API Çalışıyor!"}

@app.get("/health")
def health_check():
    return {"status": "healthy"}

# Kategori ID → okunabilir Türkçe etiket + emoji eşlemesi
CATEGORY_LABELS = {
    "personel_ilani":        {"label": "Personel İlanı",             "emoji": "👤"},
    "staj_hareketliligi":    {"label": "Staj Hareketliliği İlanı",   "emoji": "🏢"},
    "ogrenci_hareketliligi": {"label": "Öğrenci Hareketliliği İlanı","emoji": "🎓"},
    "uygulama_el_kitabi":    {"label": "Uygulama El Kitabı",         "emoji": "📖"},
    "ikili_anlasmalar":      {"label": "İkili Anlaşmalar",           "emoji": "🤝"},
    "erasmus_yonergesi":     {"label": "Erasmus Yönergesi",          "emoji": "📋"},
}

# Endpoint 0: Yüklü PDF Listesi
@app.get("/documents")
def list_documents():
    """
    processed_files.json'dan mevcut yüklü PDF belgelerini okuyarak
    dosya adı, kategori ID'si ve okunabilir etiketiyle birlikte döndürür.
    """
    try:
        from backend.document_processor import load_processed_files
        processed = load_processed_files()
        documents = []
        for filename, meta in processed.items():
            category = meta.get("category") if isinstance(meta, dict) else None
            cat_info = CATEGORY_LABELS.get(category, {"label": "Diğer Belge", "emoji": "📄"})
            documents.append({
                "filename": filename,
                "category": category,
                "category_label": cat_info["label"],
                "emoji": cat_info["emoji"],
            })
        # Kategori etiketine göre sırala
        documents.sort(key=lambda x: x["category_label"])
        return {"documents": documents}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Endpoint 1: PDF Dosyası Yükleme İşlemi
@app.post("/upload")
async def upload_document(file: UploadFile = File(...)):
    """
    Kullanıcıdan PDF dosyası alır, docs/ klasörüne kaydeder.
    Ardından document_processor.py aracılığıyla parçalayıp (chunking) veritabanına atar.

    Akıllı Güncelleme:
    - Yüklenen PDF'in kategorisi tespit edilir (staj, öğrenci, personel, vb.).
    - Aynı kategoride eski bir PDF varsa:
        1. ChromaDB'den eski PDF'e ait tüm chunk'lar silinir.
        2. docs/ klasöründen eski PDF fiziksel olarak silinir.
    - Yeni PDF chunk'lanarak ChromaDB'ye eklenir.
    - Hiçbir kategoriye uymayan PDF'ler (yeni tür belgeler) direkt eklenir, silme yapılmaz.
    """
    try:
        # Sadece PDF dosyalarına izin veriyoruz
        if not file.filename.lower().endswith(".pdf"):
            raise HTTPException(status_code=400, detail="Sadece PDF dosyaları desteklenmektedir.")

        # docs klasörünün olduğundan emin oluyoruz (Yoksa oluşturur)
        DOCS_DIR.mkdir(parents=True, exist_ok=True)

        file_path = DOCS_DIR / file.filename

        # Yüklenen dosyayı diske yazıyoruz
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        # Dosya kaydedildikten sonra parçalama işlemi (document processing) başlıyor.
        # process_documents() artık üç değer döndürüyor:
        #   chunks       → yeni PDF'den üretilen chunk'lar
        #   new_hashes   → güncellenmiş processed_files sözlüğü
        #   old_filename → aynı kategorideki eski dosya adı (yoksa None)
        chunks, new_hashes, old_filename = process_documents(target_filename=file.filename)

        deleted_info = ""

        # Eski PDF varsa önce temizlik yap
        if old_filename:
            # 1. ChromaDB'den eski dosyaya ait tüm chunk'ları sil
            deleted_count = delete_documents_by_source(old_filename)

            # 2. docs/ klasöründen eski PDF'yi fiziksel olarak sil
            old_file_path = DOCS_DIR / old_filename
            if old_file_path.exists():
                old_file_path.unlink()
                print(f"Eski PDF silindi (disk): {old_filename}")

            deleted_info = f" Eski '{old_filename}' dosyası ({deleted_count} chunk) kaldırıldı."

        # Yeni chunk'ları ChromaDB'ye ekle
        if chunks:
            add_documents_to_db(chunks)
            # ChromaDB'ye ekleme başarılı olursa JSON dosyasını GÜNCELLE
            save_processed_files(new_hashes)
            message = (
                f"{file.filename} başarıyla yüklendi ve {len(chunks)} parça halinde "
                f"veritabanına eklendi.{deleted_info}"
            )
        else:
            # Chunk üretilmedi → dosya daha önce işlenmiş (aynı içerik)
            # Yine de JSON'u kaydet (eski kaydı temizledik olabilir)
            save_processed_files(new_hashes)
            message = (
                f"{file.filename} yüklendi ancak değişiklik tespit edilmedi "
                f"(daha önce işlenmiş olabilir).{deleted_info}"
            )

        return {"status": "success", "message": message}

    except Exception as e:
        # Beklenmedik hatalarda sunucu çökmesin diye HTTP 500 koduyla kullanıcıya dönüyoruz
        raise HTTPException(status_code=500, detail=str(e))

# Endpoint 2: Chatbot'a Soru Sorma İşlemi
@app.post("/chat")
@limiter.limit("10/minute")  # Bir IP'den dakikada en fazla 10 soru
@limiter.limit("50/hour")    # Bir IP'den saatte en fazla 50 soru
def chat_with_bot(request: Request, body: ChatRequest):
    """
    Kullanıcının sorusunu ve sohbet geçmişini alır, RAG zincirinden geçirip 
    cevap ve kaynak listesiyle beraber frontend'e geri döner.
    """
    try:
        # Soru uzunluk kontrolü (backend güvenlik duvarı - maksimum 200 karakter)
        if len(body.query) > 200:
            raise HTTPException(
                status_code=400,
                detail=f"Soru çok uzun ({len(body.query)} karakter). Maksimum 200 karakter girebilirsiniz."
            )

        # Frontend'den gelen dict formatındaki chat_history'yi LangChain'in anlayacağı mesaj formatına çeviriyoruz.
        # Örneğin: {"role": "user", "content": "merhaba"} -> HumanMessage(content="merhaba")
        formatted_history = []
        for msg in body.chat_history:
            role = msg.get("role", "")
            content = msg.get("content", "")
            
            if role in ["user", "human"]:
                formatted_history.append(HumanMessage(content=content))
            elif role in ["assistant", "ai", "bot"]:
                formatted_history.append(AIMessage(content=content))
                
        # LangChain LLM Pipeline'ını çağırıp cevabı alıyoruz (rag_pipeline.py güncellendi ve artık sözlük dönüyor)
        
        # Memory: Eğer session_id gönderildiyse önceki konuşmaların özetini al
        conversation_summary = ""
        if body.session_id:
            from backend.usage_tracker import get_conversation_summary
            conversation_summary = get_conversation_summary(session_id=body.session_id, n=5)
        
        result = get_answer(
            body.query,
            formatted_history,
            conversation_summary=conversation_summary,
            session_id=body.session_id or ""
        )
        
        # Sonucu JSON formatında dönüyoruz
        return {
            "answer": result["answer"]
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Endpoint 3: Token Kullanım Özeti
@app.get("/api/usage/summary")
def get_usage_summary_endpoint():
    """Toplam token, maliyet ve sorgu sayısını döndürür."""
    try:
        from backend.usage_tracker import get_usage_summary
        return get_usage_summary()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Endpoint 4: Token Kullanım Geçmişi
@app.get("/api/usage/history")
def get_usage_history_endpoint(limit: int = 50):
    """Geçmiş token kullanım loglarını döndürür."""
    try:
        from backend.usage_tracker import get_usage_history
        return get_usage_history(limit=limit)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# Endpoint 5: PDF Belgesi Silme
@app.delete("/documents/{filename}")
async def delete_document(filename: str):
    """
    Belirtilen PDF dosyasini:
    1. ChromaDB'den (vektor veritabanindan) kaldirir.
    2. docs/ klasoründen fiziksel olarak siler.
    3. processed_files.json kaydini temizler.
    """
    try:
        from backend.document_processor import load_processed_files, save_processed_files

        # Guvenlik kontrolü: yalnizca .pdf uzantili dosyalara izin ver
        if not filename.lower().endswith(".pdf"):
            raise HTTPException(status_code=400, detail="Sadece PDF dosyalari silinebilir.")

        # processed_files.json'da bu dosya kayitli mi?
        processed = load_processed_files()
        if filename not in processed:
            raise HTTPException(status_code=404, detail=f"'{filename}' kayitli belgeler arasinda bulunamadi.")

        # 1. ChromaDB'den kaynaklari temizle
        deleted_count = delete_documents_by_source(filename)

        # 2. Fiziksel dosyayi sil
        file_path = DOCS_DIR / filename
        if file_path.exists():
            file_path.unlink()

        # 3. processed_files.json kaydini temizle
        processed.pop(filename, None)
        save_processed_files(processed)

        return {
            "status": "success",
            "message": f"'{filename}' basariyla silindi. ({deleted_count} chunk kaldirildi.)"
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
