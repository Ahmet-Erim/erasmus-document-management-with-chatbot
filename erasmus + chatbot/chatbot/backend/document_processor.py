import os
import hashlib
import json
import unicodedata
import pymupdf4llm
from pathlib import Path
from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter

# Proje ana dizin yollarını belirliyoruz (backend klasörünün bir üst dizini)
BASE_DIR = Path(__file__).resolve().parent.parent
DOCS_DIR = BASE_DIR / "docs"
VECTOR_STORE_DIR = BASE_DIR / "vector_store"
PROCESSED_FILES_JSON = VECTOR_STORE_DIR / "processed_files.json"

# ---------------------------------------------------------------------------
# PDF Kategori Tanımları
# Dosya adında geçen anahtar kelimelerle PDF kategorisini tespit ederiz.
# Kategori ID'leri sabit kalır; dosya adı her güncellemede değişebilir.
# ---------------------------------------------------------------------------
CATEGORY_RULES = [
    # (kategori_id, [zorunlu anahtar kelimelerden EN AZ BİRİ bulunmalı])
    # Önce daha spesifik kurallar, en sona genel olanlar
    ("staj_hareketliligi",     ["staj"]),
    ("ogrenci_hareketliligi",  ["ogrenim", "ogrenci"]),
    ("personel_ilani",         ["personel"]),
    ("uygulama_el_kitabi",     ["uygulama", "el-kitab", "el_kitab", "kitab"]),
    ("ikili_anlasmalar",       ["ikili"]),
    ("erasmus_yonergesi",      ["yonerg"]),
]


def get_document_category(filename: str) -> str | None:
    """
    Dosya adını küçük harfe çevirerek CATEGORY_RULES ile eşleştirir.
    Hiçbir kategoriye uymayan dosyalar için None döner
    (bilinmeyen PDF → mevcut hiçbir şey silinmeden direkt eklenir).
    """
    name_lower = filename.lower()
    for category_id, keywords in CATEGORY_RULES:
        if any(kw in name_lower for kw in keywords):
            return category_id
    return None


def calculate_md5(file_path: str) -> str:
    """Belirtilen dosyanın MD5 özetini hesaplar."""
    hash_md5 = hashlib.md5()
    with open(file_path, "rb") as f:
        # Dosya çok büyükse belleği (RAM) şişirmemek için dosyayı 4KB'lık parçalar halinde okuyoruz
        for chunk in iter(lambda: f.read(4096), b""):
            hash_md5.update(chunk)
    return hash_md5.hexdigest()


def load_processed_files() -> dict:
    """
    İşlenmiş dosyaların kayıtlarını içeren JSON dosyasını okur.

    Eski format (geriye dönük uyumluluk):
        { "dosya.pdf": "md5hash" }

    Yeni format:
        { "dosya.pdf": { "hash": "md5hash", "category": "kategori_id" } }

    Her iki format da okunabilir; yeni kayıtlar daima yeni formatta yazılır.
    """
    if PROCESSED_FILES_JSON.exists():
        with open(PROCESSED_FILES_JSON, "r", encoding="utf-8") as f:
            raw = json.load(f)
        # Eski format ise yeni formata dönüştür
        migrated = {}
        for fname, val in raw.items():
            if isinstance(val, str):
                # Eski format: sadece hash string
                migrated[fname] = {
                    "hash": val,
                    "category": get_document_category(fname),
                }
            else:
                migrated[fname] = val
        return migrated
    return {}


def save_processed_files(processed_files: dict):
    """Güncel kayıtları JSON dosyasına kaydeder (yeni format)."""
    VECTOR_STORE_DIR.mkdir(parents=True, exist_ok=True)
    with open(PROCESSED_FILES_JSON, "w", encoding="utf-8") as f:
        json.dump(processed_files, f, indent=4, ensure_ascii=False)


def find_old_document_by_category(category_id: str, processed_files: dict, exclude_filename: str = "") -> str | None:
    """
    processed_files içinde verilen kategori ID'ye sahip eski bir dosya adı arar.
    Yeni yüklenen dosyanın kendi adı (exclude_filename) sonuçtan hariç tutulur.
    Bulunursa eski dosya adını döner, yoksa None döner.
    """
    if not category_id:
        return None
    for fname, meta in processed_files.items():
        if fname == exclude_filename:
            continue
        stored_category = meta.get("category") if isinstance(meta, dict) else None
        if stored_category == category_id:
            return fname
    return None


def pdf_to_markdown(pdf_path: str) -> str:
    """pymupdf4llm kütüphanesini kullanarak PDF'i Markdown metnine çevirir."""
    md_text = pymupdf4llm.to_markdown(pdf_path)
    # UTF-8 normalize et - Türkçe karakterlerin bozulmaması için
    md_text = unicodedata.normalize('NFC', md_text)
    # Encoding güvenliği: bytes üzerinden geçirerek garanti et
    md_text = md_text.encode('utf-8', errors='replace').decode('utf-8')
    return md_text


def hierarchical_chunking(markdown_text: str):
    """LangChain'in MarkdownHeaderTextSplitter'ını kullanarak Markdown'ı başlıklara göre anlamlı parçalara böler."""
    # LLM'in bağlamı kaybetmemesi için metni hangi Markdown başlıklarına (Header) göre böleceğimizi belirliyoruz.
    headers_to_split_on = [
        ("#", "Header 1"),
        ("##", "Header 2"),
        ("###", "Header 3"),
    ]

    # Bölücü (splitter) objesini oluştur
    markdown_splitter = MarkdownHeaderTextSplitter(headers_to_split_on=headers_to_split_on)

    # Metni parçalara (chunk'lara) ayırıyoruz.
    md_header_splits = markdown_splitter.split_text(markdown_text)

    # 2. Aşama İyileştirme (İkincil Parçalama):
    # Bir başlığın altında binlerce kelime olabilir. Bu durum LLM'in kafasını karıştırır.
    # Bu yüzden başlıklarla ayırdığımız metinleri ekstra olarak karakter sayısına göre (1000 karakter) bölüyoruz.
    # chunk_overlap=200 sayesinde parçalar bölündüğünde kelime veya cümle kayıpları yaşanmaz.
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1500,
        chunk_overlap=300
    )
    final_splits = text_splitter.split_documents(md_header_splits)

    return final_splits


def process_documents(target_filename: str = None):
    """
    docs klasöründeki PDF'leri işler. target_filename verilirse sadece o dosyayı işler.

    Döndürdüğü değerler:
        all_chunks       : ChromaDB'ye eklenecek yeni chunk listesi
        new_hashes       : Güncellenmiş processed_files sözlüğü (kaydetmek çağırana ait)
        old_filename     : Aynı kategoride bulunan ESKİ dosya adı (yoksa None)
                          → Çağıran (main.py) bu dosyayı ChromaDB'den ve disk'ten silmelidir.
    """
    # Daha önce işlenmiş dosyaların kayıtlarını al
    processed_files = load_processed_files()
    all_chunks = []
    old_filename = None  # Silinmesi gereken eski dosya adı

    if not DOCS_DIR.exists():
        print(f"Uyarı: {DOCS_DIR} klasörü bulunamadı.")
        return all_chunks, processed_files, old_filename

    for filename in os.listdir(DOCS_DIR):
        if filename.lower().endswith(".pdf"):
            # Sadece yüklenen spesifik dosyayı işle (eğer bir hedef belirtilmişse)
            if target_filename and filename != target_filename:
                continue
            file_path = DOCS_DIR / filename

            # 1. Artımlı İşleme (Incremental Ingestion)
            current_hash = calculate_md5(str(file_path))

            # Dosya JSON'da varsa ve hash değeri aynıysa dosya değişmemiştir, işlemi atla
            stored = processed_files.get(filename)
            stored_hash = stored.get("hash") if isinstance(stored, dict) else stored
            if stored_hash and stored_hash == current_hash:
                print(f"Es geçiliyor (Değişiklik yok): {filename}")
                continue

            print(f"İşleniyor: {filename}")

            # 2. Kategori Tespiti — Yeni PDF'in kategorisini belirle
            new_category = get_document_category(filename)
            if new_category:
                print(f"  Kategori: {new_category}")
                # Aynı kategoride daha önce işlenmiş eski bir dosya var mı?
                old_filename = find_old_document_by_category(
                    new_category, processed_files, exclude_filename=filename
                )
                if old_filename:
                    print(f"  Eski dosya tespit edildi (silinecek): {old_filename}")
                    # Eski kaydı JSON'dan kaldır (silme işleminin kendisi main.py'de yapılır)
                    processed_files.pop(old_filename, None)
            else:
                print(f"  Kategori: Bilinmiyor — mevcut hiçbir şey silinmeyecek, direkt eklenecek.")

            # 3. PDF'den Markdown'a Dönüştürme
            markdown_text = pdf_to_markdown(str(file_path))

            # 4. Hiyerarşik Parçalama (Hierarchical Chunking)
            chunks = hierarchical_chunking(markdown_text)

            # Parçaların hangi dosyadan geldiğini bilmek için metadata'ya kaynak dosya adını ekliyoruz
            for chunk in chunks:
                chunk.metadata["source"] = filename
                chunk.metadata["category"] = new_category or "unknown"

            all_chunks.extend(chunks)

            # Dosya başarıyla işlendiği için güncel hash'ini ve kategorisini kayıt defterine ekle
            processed_files[filename] = {
                "hash": current_hash,
                "category": new_category,
            }

    # NOT: Artık JSON dosyasına kaydetme işlemini burada YAPMIYORUZ.
    # main.py dosyası, veritabanına ekleme başarılı olursa JSON'u kaydedecek.
    # Aksi takdirde, veritabanı çökse bile dosya işlenmiş sayılır ve bug oluşur.
    return all_chunks, processed_files, old_filename


if __name__ == "__main__":
    # Test amaçlı doğrudan çalıştırılırsa işlemi başlatır ve sonucu yazdırır
    print("Doküman işleme başlatılıyor...")
    chunks, hashes, old_file = process_documents()
    save_processed_files(hashes)
    print(f"İşlem tamamlandı. Toplam {len(chunks)} yeni chunk oluşturuldu/işlendi.")
    if old_file:
        print(f"Eski dosya tespit edildi (manuel silme gerekebilir): {old_file}")
