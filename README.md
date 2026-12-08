# 🇪🇺 Erasmus Document Management System + AI Chatbot

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![LangChain](https://img.shields.io/badge/LangChain-RAG-1C3C3C)
![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?logo=google&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

**[English](#english) · [Türkçe](#türkçe)**

---

## English

Two connected projects built for a university Erasmus+ office:

1. **Erasmus Document Management System**: a full-stack Node.js web app that digitises the Erasmus+ mobility document workflow.
2. **RAG Chatbot**: an AI assistant that answers questions about Erasmus regulations and announcements using the office's own PDF documents. It is embedded in the web app as a chat widget.

### 📄 Erasmus Document Management System

- **Three roles**: Admin, Coordinator and Student, each with its own dashboard.
- **Mobility management**: coordinators create mobility records (student study/traineeship, staff teaching/training) and the required document checklist is filled in automatically.
- **Ordered approval workflow**: "after return" documents stay locked until every "before departure" document is approved.
- **Secure uploads**: PDF/JPG/PNG only, size-limited, stored per user outside the web root.
- **Document templates**: students fill in a form and download a completed `.docx` document.
- **Announcements**, `bcrypt`-hashed passwords, session-based login and an error audit log.

**Stack:** Node.js, Express, EJS, SQLite (`better-sqlite3`), `express-session`, `bcryptjs`, `multer`

### 🤖 RAG Chatbot

- **Retrieval-Augmented Generation** over official Erasmus PDFs (guidelines, calls, bilateral agreements).
- **Query expansion + multi-query retrieval**: the question is rewritten into several search queries and the results are merged for better context.
- **Document management API**: upload or delete PDFs, which are chunked and indexed in a Chroma vector store.
- **Rate limiting** per IP (10/minute, 50/hour) and a **usage dashboard** that tracks tokens per request.

**Stack:** Python, FastAPI, LangChain, Google Gemini (chat + embeddings), ChromaDB, PyMuPDF, SlowAPI, SQLite

### Getting Started

**Web app** (Node.js 18+):

```bash
cd "erasmus + chatbot/erasmus-document-management-main"
npm install
cp .env.example .env     # edit the values
npm run seed             # creates the initial admin and coordinator accounts
npm start                # http://localhost:1904
```

**Chatbot** (Python 3.10+ and a Google AI Studio API key):

```bash
cd "erasmus + chatbot/chatbot"
pip install -r requirements.txt
cp .env.example .env     # set GOOGLE_API_KEY
uvicorn backend.main:app --port 8000
```

The web app's chat widget talks to the chatbot at `http://localhost:8000`.

### Documentation

- [Erasmus Document Management System](erasmus%20%2B%20chatbot/erasmus-document-management-main/README.md)
- [Chatbot](erasmus%20%2B%20chatbot/chatbot/README.md)

### Privacy

The database, uploaded files, filled templates and `.env` files are git-ignored, so no student data is committed to this repository.

---

## Türkçe

Bir üniversitenin Erasmus+ ofisi için geliştirilmiş, birbirine bağlı iki proje:

1. **Erasmus Belge Yönetim Sistemi**: Erasmus+ hareketlilik belge sürecini dijitalleştiren tam yığın (full-stack) bir Node.js web uygulaması.
2. **RAG Chatbot**: Ofisin kendi PDF belgelerini kullanarak Erasmus yönergeleri ve ilanları hakkındaki soruları yanıtlayan bir yapay zeka asistanı. Web uygulamasına sohbet penceresi (widget) olarak gömülüdür.

### 📄 Erasmus Belge Yönetim Sistemi

- **Üç rol**: Admin, Koordinatör ve Öğrenci; her birinin kendi paneli vardır.
- **Hareketlilik yönetimi**: Koordinatör hareketlilik kaydı oluşturur (öğrenci öğrenim/staj, personel eğitim alma/verme) ve gerekli belge listesi otomatik dolar.
- **Sıralı onay akışı**: "Gitmeden önce" belgelerinin tamamı onaylanmadan "döndükten sonra" belgeleri kilitli kalır.
- **Güvenli dosya yükleme**: Yalnızca PDF/JPG/PNG, boyut sınırlı, kullanıcı bazında ve web kök dizini dışında saklanır.
- **Belge şablonları**: Öğrenci formu doldurur ve tamamlanmış `.docx` belgeyi indirir.
- **Duyurular**, `bcrypt` ile hash'lenmiş şifreler, oturum bazlı giriş ve hata günlüğü.

**Teknolojiler:** Node.js, Express, EJS, SQLite (`better-sqlite3`), `express-session`, `bcryptjs`, `multer`

### 🤖 RAG Chatbot

- Resmi Erasmus PDF'leri (yönergeler, ilanlar, ikili anlaşmalar) üzerinde **Retrieval-Augmented Generation (RAG)**.
- **Sorgu genişletme + çoklu sorgu ile arama**: Soru birkaç farklı arama sorgusuna dönüştürülür ve sonuçlar birleştirilerek daha iyi bağlam elde edilir.
- **Belge yönetim API'si**: PDF yükleme ve silme; belgeler parçalara ayrılıp Chroma vektör veritabanında indekslenir.
- IP başına **istek sınırlama** (dakikada 10, saatte 50) ve istek başına token kullanımını izleyen **kullanım paneli**.

**Teknolojiler:** Python, FastAPI, LangChain, Google Gemini (sohbet + embedding), ChromaDB, PyMuPDF, SlowAPI, SQLite

### Kurulum ve Çalıştırma

**Web uygulaması** (Node.js 18+):

```bash
cd "erasmus + chatbot/erasmus-document-management-main"
npm install
cp .env.example .env     # değerleri düzenle
npm run seed             # başlangıç admin ve koordinatör hesaplarını oluşturur
npm start                # http://localhost:1904
```

**Chatbot** (Python 3.10+ ve bir Google AI Studio API anahtarı):

```bash
cd "erasmus + chatbot/chatbot"
pip install -r requirements.txt
cp .env.example .env     # GOOGLE_API_KEY değerini gir
uvicorn backend.main:app --port 8000
```

Web uygulamasındaki sohbet penceresi chatbot'a `http://localhost:8000` adresinden bağlanır.

### Dokümantasyon

- [Erasmus Belge Yönetim Sistemi](erasmus%20%2B%20chatbot/erasmus-document-management-main/README.md)
- [Chatbot](erasmus%20%2B%20chatbot/chatbot/README.md)

### Gizlilik

Veritabanı, yüklenen dosyalar, doldurulmuş şablonlar ve `.env` dosyaları git tarafından yok sayılır; bu sayede depoya öğrenci verisi işlenmez.
