import sqlite3
import threading
from pathlib import Path
from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.outputs import LLMResult
from typing import Any, Dict, List
import json
import os

# Maliyetler
# 1 Milyon input token = $0.30
# 1 Milyon output token = $2.50
INPUT_TOKEN_COST_PER_MILLION = 0.30
OUTPUT_TOKEN_COST_PER_MILLION = 2.50

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "usage.db"

# Thread safety for sqlite
db_lock = threading.Lock()

def init_db():
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS token_usage (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    query TEXT,
                    input_tokens INTEGER,
                    output_tokens INTEGER,
                    total_tokens INTEGER,
                    total_cost REAL,
                    model_name TEXT
                )
            ''')
            # Oturum bazlı soru geçmişi (memory için)
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS conversation_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    question TEXT NOT NULL,
                    answer TEXT NOT NULL,
                    summary TEXT DEFAULT NULL
                )
            ''')
            # Özet önbellek tablosu (session başına tek özet saklar)
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS conversation_summaries (
                    session_id TEXT PRIMARY KEY,
                    summary TEXT NOT NULL,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            ''')
            conn.commit()

# Ensure DB is created on import
init_db()

def log_usage(query: str, input_tokens: int, output_tokens: int, model_name: str = "gemini-3.5-flash-lite"):
    total_tokens = input_tokens + output_tokens
    
    # Maliyet hesaplama
    input_cost = (input_tokens / 1_000_000) * INPUT_TOKEN_COST_PER_MILLION
    output_cost = (output_tokens / 1_000_000) * OUTPUT_TOKEN_COST_PER_MILLION
    total_cost = input_cost + output_cost
    
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO token_usage (query, input_tokens, output_tokens, total_tokens, total_cost, model_name)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (query, input_tokens, output_tokens, total_tokens, total_cost, model_name))
            conn.commit()
            
def get_usage_summary() -> dict:
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                SELECT 
                    COUNT(id) as total_requests,
                    SUM(input_tokens) as total_input,
                    SUM(output_tokens) as total_output,
                    SUM(total_cost) as total_cost
                FROM token_usage
            ''')
            row = cursor.fetchone()
            
    return {
        "total_requests": row[0] or 0,
        "total_input_tokens": row[1] or 0,
        "total_output_tokens": row[2] or 0,
        "total_tokens": (row[1] or 0) + (row[2] or 0),
        "total_cost": row[3] or 0.0
    }

# ─────────────────────────────────────────────────────────────────
# CONVERSATION MEMORY FONKSİYONLARI
# ─────────────────────────────────────────────────────────────────

def save_conversation_turn(session_id: str, question: str, answer: str):
    """Bir soru-cevap turunu veritabanına kaydeder."""
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO conversation_history (session_id, question, answer)
                VALUES (?, ?, ?)
            ''', (session_id, question, answer))
            conn.commit()


def get_last_n_turns(session_id: str, n: int = 5) -> list:
    """Bir oturumun son n soru-cevap turunu döndürür."""
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                SELECT question, answer
                FROM conversation_history
                WHERE session_id = ?
                ORDER BY timestamp DESC
                LIMIT ?
            ''', (session_id, n))
            rows = cursor.fetchall()
    # Kronolojik sıraya çevir (DESC'ten ASC'e)
    return list(reversed(rows))


def get_conversation_summary(session_id: str, n: int = 5) -> str:
    """
    Bir oturumun son n turunu LLM ile özetler ve önbelleğe alır.
    Mevcut önceki özet varsa onu da baz alarak günceller (rolling summary).
    Hiç geçmiş yoksa boş string döner.
    """
    turns = get_last_n_turns(session_id=session_id, n=n)
    if not turns:
        return ""

    # Mevcut önbelleklenmiş özeti al
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute(
                'SELECT summary FROM conversation_summaries WHERE session_id = ?',
                (session_id,)
            )
            row = cursor.fetchone()
    cached_summary = row[0] if row else ""

    # Son turları metin haline getir
    turns_text = ""
    for i, (q, a) in enumerate(turns, 1):
        turns_text += f"{i}. Soru: {q}\n   Cevap özeti: {a[:200]}...\n"

    # LLM prompt: yeni turları + varsa eski özeti birleştir
    if cached_summary:
        summary_prompt = (
            f"Aşağıda bir kullanıcının daha önceki soru-cevap özetini ve son sorduğu yeni soruları görüyorsun.\n"
            f"Bunları BİRLEŞTİREREK tek bir kısa ve öz Türkçe özet yaz (maksimum 3-4 cümle). "
            f"Sadece özeti yaz, başka bir şey ekleme.\n\n"
            f"Önceki Özet:\n{cached_summary}\n\n"
            f"Yeni Sorular:\n{turns_text}"
        )
    else:
        summary_prompt = (
            f"Aşağıdaki soru-cevap geçmişini 3-4 cümleyle Türkçe özetle. "
            f"Sadece özeti yaz, başka bir şey ekleme.\n\n{turns_text}"
        )

    try:
        # Lazy import: rag_pipeline circular import'tan kaçınmak için
        from langchain_google_genai import ChatGoogleGenerativeAI
        summary_llm = ChatGoogleGenerativeAI(
            model="gemini-3.5-flash-lite",
            max_output_tokens=200,
            google_api_key=os.environ.get("GOOGLE_API_KEY", "")
        )
        response = summary_llm.invoke(summary_prompt)
        new_summary = response.content
        if isinstance(new_summary, list):
            new_summary = " ".join([b.get("text", "") for b in new_summary if isinstance(b, dict)])
        new_summary = new_summary.strip()
    except Exception as e:
        print(f"Özet oluşturma hatası: {e}")
        # Hata durumunda ham turları kısaltarak döndür
        new_summary = turns_text[:500]

    # Yeni özeti önbelleğe yaz
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO conversation_summaries (session_id, summary, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(session_id) DO UPDATE
                SET summary = excluded.summary, updated_at = excluded.updated_at
            ''', (session_id, new_summary))
            conn.commit()

    return new_summary

def get_usage_history(limit: int = 50) -> list:
    with db_lock:
        with sqlite3.connect(DB_PATH) as conn:
            cursor = conn.cursor()
            cursor.execute('''
                SELECT id, timestamp, query, input_tokens, output_tokens, total_cost, model_name
                FROM token_usage
                ORDER BY timestamp DESC
                LIMIT ?
            ''', (limit,))
            rows = cursor.fetchall()
            
    history = []
    for row in rows:
        history.append({
            "id": row[0],
            "timestamp": row[1],
            "query": row[2],
            "input_tokens": row[3],
            "output_tokens": row[4],
            "total_cost": row[5],
            "model_name": row[6]
        })
    return history

class GeminiTokenTrackerCallback(BaseCallbackHandler):
    """
    Özel LangChain Callback Handler.
    LLM yanıtını tamamladığında çalışır ve Gemini'nin döndürdüğü token usage verisini alır.
    """
    def __init__(self, query: str):
        super().__init__()
        self.query = query
        self.input_tokens = 0
        self.output_tokens = 0
        
    def on_llm_end(self, response: LLMResult, **kwargs: Any) -> Any:
        self.on_chat_model_end(response, **kwargs)

    def on_chat_model_end(self, response: LLMResult, **kwargs: Any) -> Any:
        try:
            # Langchain'in döndürdüğü generation objesini parse ediyoruz
            message = response.generations[0][0].message
            
            # ChatGoogleGenerativeAI usage_metadata objesini direkt message.usage_metadata içinde barındırır
            if hasattr(message, "usage_metadata") and isinstance(message.usage_metadata, dict):
                self.input_tokens += message.usage_metadata.get("input_tokens", 0)
                self.output_tokens += message.usage_metadata.get("output_tokens", 0)
        except Exception as e:
            print(f"Token takibi sırasında hata: {e}")
            
    def save_usage(self):
        """Zincir çağrısı bittikten sonra manuel olarak kaydedilmesi için"""
        if self.input_tokens > 0 or self.output_tokens > 0:
            log_usage(self.query, self.input_tokens, self.output_tokens)
