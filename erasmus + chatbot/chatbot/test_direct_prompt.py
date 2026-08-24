import os
from dotenv import load_dotenv
load_dotenv()
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.prompts import ChatPromptTemplate

# Doğrudan chunk içeriğini vererek modelin anlayıp anlayamadığını test et
CHUNK = """Personel hareketliliği dosyalarında veya e-arşivlerde aşağıdaki belgelerin bulunması zorunludur:
1. Kurumlararası anlaşma (Personel dosyasında değil ayrı bir klasörde arşivlenmeli)
2. Başvuru formu,
3. Davet mektubu,
4. Personel ile Yükseköğretim Kurumu arasında imzalanan hibe sözleşmesi,
5. Personel hareketlilik belgesi/katılım belgesi,
6. Çalışma programı (iş planı),
7. Nitelikler belgesi (varsa)"""

QUESTION = "katılım belgesinde ne yazmalı?"

system = (
    "Sen, kullanıcının sorularını SADECE sana sağlanan bağlam (context) bilgisine göre cevaplayan uzman bir asistansın. "
    "Bağlamdaki tüm parçaları dikkatlice oku; bilgi doğrudan söylenmese bile mantıksal çıkarım yap. "
    "Soru kategörileri, başlıklar veya listeler içerebilir; bunları da dikkate al. "
    "Sadece bağlamda hiçbir şekilde ilgili bilgi YOKSA 'İlgili bilgi yüklenen dökümanlarda bulunamadı.' de. "
    "Cevabın kısa tutmaya çalış; eğer liste varsa virgüllü tek cümle olarak sırala. "
    "Tüm cevaplarını Türkçe ver.\n\n"
    "Bağlam:\n{context}"
)

prompt = ChatPromptTemplate.from_messages([
    ("system", system),
    ("human", "{input}"),
])

llm = ChatGoogleGenerativeAI(model="gemini-3.5-flash", temperature=0, max_output_tokens=1500)
chain = prompt | llm

result = chain.invoke({"context": CHUNK, "input": QUESTION})
print("CEVAP:", result.content)
