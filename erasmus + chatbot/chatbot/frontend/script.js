document.addEventListener("DOMContentLoaded", () => {
    // ═══════════════════════════════════════════════════════════
    // DOM ELEMENTLERİ
    // ═══════════════════════════════════════════════════════════
    const toggleBtn        = document.getElementById("chatbot-toggle-btn");
    const closeBtn         = document.getElementById("close-chatbot-btn");
    const panel            = document.getElementById("chatbot-panel");

    // Ekranlar
    const faqScreen        = document.getElementById("faq-screen");
    const chatScreen       = document.getElementById("chat-screen");

    // FAQ ekranı
    const faqListEl        = document.getElementById("faq-list");
    const goToChatBtn      = document.getElementById("go-to-chat-btn");
    const backToFaqBtn     = document.getElementById("back-to-faq-btn");

    // Chat ekranı
    const messagesContainer = document.getElementById("chatbot-messages");
    const chatInput         = document.getElementById("chat-input");
    const sendBtn           = document.getElementById("send-msg-btn");
    const charCountEl       = document.getElementById("char-count");

    // PDF yükleme
    const uploadBtn         = document.getElementById("upload-pdf-btn");
    const fileInput         = document.getElementById("pdf-upload-input");

    // Ayarlar modali
    const openSettingsBtn   = document.getElementById("open-settings-btn");
    const settingsOverlay   = document.getElementById("settings-modal-overlay");
    const closeSettingsBtn  = document.getElementById("close-settings-btn");
    const addFaqBtn         = document.getElementById("add-faq-btn");
    const newQuestionInput  = document.getElementById("new-question-input");
    const newAnswerInput    = document.getElementById("new-answer-input");
    const settingsFaqList   = document.getElementById("settings-faq-list");
    const faqCountBadge     = document.getElementById("faq-count-badge");

    const MAX_CHARS = 200;

    // ═══════════════════════════════════════════════════════════
    // OTURUM & DURUM
    // ═══════════════════════════════════════════════════════════
    let chatHistory = [];

    const sessionId = (typeof crypto !== "undefined" && crypto.randomUUID)
        ? crypto.randomUUID()
        : "session-" + Date.now() + "-" + Math.random().toString(36).slice(2);

    // ═══════════════════════════════════════════════════════════
    // FAQ VERİSİ — localStorage + varsayılanlar
    // ═══════════════════════════════════════════════════════════
    const DEFAULT_FAQ = [
        {
            id: "faq-1",
            soru: "Erasmus'a kimler başvurabilir?",
            cevap: "Erasmus programına; kayıtlı olduğu yükseköğretim kurumunun aktif öğrencisi olan, en az bir yıl lisans eğitimini tamamlamış ve kurumun belirlediği not ortalamasını karşılayan öğrenciler başvurabilir. Engelli öğrenciler ve dezavantajlı gruplar ek destek alabilir."
        },
        {
            id: "faq-2",
            soru: "Hibe miktarı ne kadar?",
            cevap: "Hibe miktarı gidilen ülkenin yaşam pahalılığına göre 3 gruba ayrılır. Grup 1 ülkelerde (İskandinav ülkeleri, İngiltere vb.) aylık 600–800 €, Grup 2 ülkelerde 500–700 €, Grup 3 ülkelerde ise 400–600 € civarındadır. Kesin rakamlar koordinatörlüğünüzden öğrenilebilir."
        },
        {
            id: "faq-3",
            soru: "Başvuru için hangi belgeler gerekli?",
            cevap: "Genellikle istenen belgeler şunlardır: başvuru formu, transkript (not dökümü), dil yeterlilik belgesi (TOEFL, YDS vb.), motivasyon mektubu, referans mektubu ve nüfus cüzdanı fotokopisi. Staj başvurularında kabul mektubu (acceptance letter) da gerekebilir."
        },
        {
            id: "faq-4",
            soru: "Hibe kesilirse ne olur?",
            cevap: "Başarısızlık veya erken dönüş durumunda ödenen hibe kısmen ya da tamamen iade edilebilir. Zorunlu nedenlerle (hastalık, aile ölümü vb.) dönen öğrenciler için istisnai değerlendirme yapılabilir. Kesin koşullar için sözleşmenizi ve kurumunuzun yönetmeliğini incelemeniz önerilir."
        },
        {
            id: "faq-5",
            soru: "Yurda döndükten sonra ne yapmalıyım?",
            cevap: "Dönüşünüzden itibaren genellikle 30 gün içinde; ev sahibi kurumdan aldığınız transkript, katılım sertifikası (Confirmation of Attendance) ve varsa staj değerlendirme formunu koordinatörlüğünüze teslim etmeniz gerekmektedir. Derslerinizin sayılması için ders tanıma (course recognition) sürecini başlatmayı unutmayın."
        }
    ];

    function loadFaq() {
        const stored = localStorage.getItem("erasmus_faq");
        if (stored) {
            try { return JSON.parse(stored); } catch(e) {}
        }
        return DEFAULT_FAQ;
    }

    function saveFaq(data) {
        localStorage.setItem("erasmus_faq", JSON.stringify(data));
    }

    let faqData = loadFaq();

    // ═══════════════════════════════════════════════════════════
    // FAQ EKRАНИ RENDER
    // ═══════════════════════════════════════════════════════════
    function renderFaqList() {
        faqListEl.innerHTML = "";

        if (faqData.length === 0) {
            faqListEl.innerHTML = '<p style="text-align:center;color:#bbb;padding:24px;font-size:13px;">Henüz soru eklenmedi.<br>⚙️ Ayarlardan ekleyebilirsiniz.</p>';
            return;
        }

        faqData.forEach((item) => {
            const wrapper = document.createElement("div");
            wrapper.className = "faq-item";

            const questionBtn = document.createElement("button");
            questionBtn.className = "faq-item-question";
            questionBtn.innerHTML = `
                <span>${escapeHtml(item.soru)}</span>
                <i class="fa-solid fa-chevron-down faq-chevron"></i>
            `;

            const answerDiv = document.createElement("div");
            answerDiv.className = "faq-item-answer";
            answerDiv.textContent = item.cevap;

            questionBtn.addEventListener("click", () => {
                const isOpen = wrapper.classList.contains("open");
                // Diğer açık olanları kapat (accordion davranışı)
                document.querySelectorAll(".faq-item.open").forEach(el => el.classList.remove("open"));
                if (!isOpen) wrapper.classList.add("open");
            });

            wrapper.appendChild(questionBtn);
            wrapper.appendChild(answerDiv);
            faqListEl.appendChild(wrapper);
        });
    }

    // ═══════════════════════════════════════════════════════════
    // EKRAN GEÇİŞLERİ
    // ═══════════════════════════════════════════════════════════
    function showFaqScreen() {
        faqScreen.classList.remove("hidden");
        chatScreen.classList.add("hidden");
    }

    function showChatScreen() {
        chatScreen.classList.remove("hidden");
        faqScreen.classList.add("hidden");
        chatInput.focus();
    }

    goToChatBtn.addEventListener("click", showChatScreen);
    backToFaqBtn.addEventListener("click", showFaqScreen);

    // ═══════════════════════════════════════════════════════════
    // PANEL AÇ / KAPAT
    // ═══════════════════════════════════════════════════════════
    const togglePanel = () => {
        panel.classList.toggle("hidden");
        if (!panel.classList.contains("hidden")) {
            renderFaqList();
            showFaqScreen(); // Her açılışta FAQ ekranından başla
        }
    };

    toggleBtn.addEventListener("click", togglePanel);
    closeBtn.addEventListener("click", togglePanel);

    // ═══════════════════════════════════════════════════════════
    // KARAKTER SAYACI
    // ═══════════════════════════════════════════════════════════
    chatInput.addEventListener("input", () => {
        const len = chatInput.value.length;
        charCountEl.textContent = len;
        charCountEl.style.color = len >= MAX_CHARS * 0.9 ? "#ff6b6b" : "";
    });

    // ═══════════════════════════════════════════════════════════
    // MESAJ EKLE
    // ═══════════════════════════════════════════════════════════
    const appendMessage = (sender, text) => {
        const msgDiv = document.createElement("div");
        msgDiv.className = `message ${sender}-message`;
        const contentDiv = document.createElement("div");
        contentDiv.className = "message-content";
        if (sender === "bot") {
            contentDiv.innerHTML = marked.parse(text);
        } else {
            contentDiv.textContent = text;
        }
        msgDiv.appendChild(contentDiv);
        messagesContainer.appendChild(msgDiv);
        scrollToBottom();
    };

    const scrollToBottom = () => {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    };

    // ═══════════════════════════════════════════════════════════
    // TYPİNG İNDİKATÖR
    // ═══════════════════════════════════════════════════════════
    let typingIndicator = null;
    const showTyping = () => {
        typingIndicator = document.createElement("div");
        typingIndicator.className = "typing-indicator";
        typingIndicator.innerHTML = `<div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>`;
        messagesContainer.appendChild(typingIndicator);
        scrollToBottom();
    };
    const hideTyping = () => {
        if (typingIndicator) { typingIndicator.remove(); typingIndicator = null; }
    };

    // ═══════════════════════════════════════════════════════════
    // MESAJ GÖNDER
    // ═══════════════════════════════════════════════════════════
    const sendMessage = async () => {
        const query = chatInput.value.trim();
        if (!query) return;

        if (query.length > MAX_CHARS) {
            appendMessage("system", `⚠️ Sorunuz çok uzun (${query.length} karakter). Lütfen ${MAX_CHARS} karakterden kısa bir soru yazın.`);
            return;
        }

        appendMessage("user", query);
        chatInput.value = "";
        charCountEl.textContent = "0";
        chatHistory.push({ role: "user", content: query });
        showTyping();

        try {
            const response = await fetch("http://localhost:8000/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    query: query,
                    chat_history: chatHistory,
                    session_id: sessionId
                })
            });

            if (response.status === 429) {
                hideTyping();
                appendMessage("system", "⏳ Çok fazla soru gönderdiniz. Lütfen 1 dakika bekleyip tekrar deneyin.");
                return;
            }

            if (!response.ok) {
                throw new Error("Sunucu ile iletişim kurulamadı (Hata Kodu: " + response.status + ")");
            }

            const data = await response.json();
            hideTyping();
            appendMessage("bot", data.answer);
            chatHistory.push({ role: "assistant", content: data.answer });

        } catch (error) {
            hideTyping();
            appendMessage("system", "Hata: " + error.message);
        }
    };

    sendBtn.addEventListener("click", sendMessage);
    chatInput.addEventListener("keypress", (e) => { if (e.key === "Enter") sendMessage(); });

    // ═══════════════════════════════════════════════════════════
    // PDF YÜKLEME
    // ═══════════════════════════════════════════════════════════
    uploadBtn.addEventListener("click", () => fileInput.click());

    fileInput.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // PDF yüklenince chat ekranına geç, bilgilendirme mesajı göster
        showChatScreen();
        appendMessage("system", `⏳ ${file.name} yükleniyor ve işleniyor... Bu işlem biraz sürebilir.`);

        const formData = new FormData();
        formData.append("file", file);

        try {
            const response = await fetch("http://localhost:8000/upload", {
                method: "POST",
                body: formData
            });
            const data = await response.json();
            if (response.ok) {
                appendMessage("system", `✅ Başarılı: ${data.message}`);
            } else {
                throw new Error(data.detail || "Yükleme başarısız.");
            }
        } catch (error) {
            appendMessage("system", `❌ Hata: ${error.message}`);
        } finally {
            fileInput.value = "";
        }
    });

    // ═══════════════════════════════════════════════════════════
    // AYARLAR MODALİ & DÜZENLEME MANTIĞI
    // ═══════════════════════════════════════════════════════════
    let editingFaqId = null;

    function resetAddForm() {
        editingFaqId = null;
        newQuestionInput.value = "";
        newAnswerInput.value = "";
        newQuestionInput.style.borderColor = "";
        newAnswerInput.style.borderColor = "";
        addFaqBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Ekle';
    }
    function renderSettingsList() {
        settingsFaqList.innerHTML = "";
        faqCountBadge.textContent = `${faqData.length} soru`;

        if (faqData.length === 0) {
            settingsFaqList.innerHTML = '<p class="settings-empty-state">Henüz soru eklenmedi.</p>';
            return;
        }

        faqData.forEach((item) => {
            const row = document.createElement("div");
            row.className = "settings-faq-item";
            row.innerHTML = `
                <div class="settings-faq-item-text">${escapeHtml(item.soru)}</div>
                <div class="settings-faq-actions">
                    <button class="settings-faq-edit-btn" data-id="${item.id}" title="Düzenle">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="settings-faq-delete-btn" data-id="${item.id}" title="Sil">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `;
            settingsFaqList.appendChild(row);
        });

        // Düzenle butonları
        settingsFaqList.querySelectorAll(".settings-faq-edit-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.id;
                const item = faqData.find(f => f.id === id);
                if (item) {
                    newQuestionInput.value = item.soru;
                    newAnswerInput.value = item.cevap;
                    editingFaqId = id;
                    addFaqBtn.innerHTML = '<i class="fa-solid fa-check"></i> Güncelle';
                    newQuestionInput.focus();
                }
            });
        });

        // Sil butonları
        settingsFaqList.querySelectorAll(".settings-faq-delete-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.id;
                faqData = faqData.filter(f => f.id !== id);
                saveFaq(faqData);
                renderSettingsList();
                renderFaqList();
                
                // Silinen öğe şu an düzenleniyorsa formu temizle
                if (editingFaqId === id) {
                    resetAddForm();
                }
            });
        });
    }

    openSettingsBtn.addEventListener("click", () => {
        renderSettingsList();
        settingsOverlay.classList.remove("hidden");
    });

    closeSettingsBtn.addEventListener("click", () => {
        settingsOverlay.classList.add("hidden");
        resetAddForm();
    });

    // Overlay arka planına tıklayınca kapat
    settingsOverlay.addEventListener("click", (e) => {
        if (e.target === settingsOverlay) {
            settingsOverlay.classList.add("hidden");
            resetAddForm();
        }
    });

    addFaqBtn.addEventListener("click", () => {
        const soru = newQuestionInput.value.trim();
        const cevap = newAnswerInput.value.trim();

        if (!soru || !cevap) {
            newQuestionInput.style.borderColor = soru ? "" : "#e74c3c";
            newAnswerInput.style.borderColor = cevap ? "" : "#e74c3c";
            return;
        }

        newQuestionInput.style.borderColor = "";
        newAnswerInput.style.borderColor = "";

        if (editingFaqId) {
            // Güncelleme modu
            const index = faqData.findIndex(f => f.id === editingFaqId);
            if (index !== -1) {
                faqData[index].soru = soru;
                faqData[index].cevap = cevap;
            }
        } else {
            // Ekleme modu
            const newItem = {
                id: "faq-" + Date.now(),
                soru,
                cevap
            };
            faqData.push(newItem);
        }

        saveFaq(faqData);
        renderSettingsList();
        renderFaqList();
        resetAddForm();
        newQuestionInput.focus();
    });

    // Enter ile ekleme (textarea hariç)
    newQuestionInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") { e.preventDefault(); addFaqBtn.click(); }
    });

    // ═══════════════════════════════════════════════════════════
    // YARDIMCI FONKSİYONLAR
    // ═══════════════════════════════════════════════════════════
    function escapeHtml(str) {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    // İlk yükleme: FAQ listesini oluştur
    renderFaqList();
});
