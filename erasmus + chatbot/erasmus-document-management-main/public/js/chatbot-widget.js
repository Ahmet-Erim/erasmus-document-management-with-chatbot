/**
 * RAG Chatbot Widget — Embeddable Edition
 * =========================================
 * Kullanım:
 *   <script src="chatbot-widget.js"></script>
 *   <script>
 *     window.initRagChatbot({ apiUrl: 'http://localhost:8000', botType: 'genel' });
 *   </script>
 *
 * Bu dosya Shadow DOM kullanarak tamamen izole bir chatbot widget'ı oluşturur.
 * Ana sitenin CSS'i widget'a, widget'ın CSS'i ana siteye sızmaz.
 */

(function () {
    'use strict';

    // Font Awesome'i Shadow DOM dışında document.head'e yükle.
    // Shadow DOM içinde @import veya <link> çalışmıyor.
    (function loadFontAwesome() {
        var FA_ID = 'rcw-fa-stylesheet';
        if (!document.getElementById(FA_ID)) {
            var link = document.createElement('link');
            link.id = FA_ID;
            link.rel = 'stylesheet';
            link.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
            link.crossOrigin = 'anonymous';
            link.referrerPolicy = 'no-referrer';
            document.head.appendChild(link);
        }
    })();


    // ═══════════════════════════════════════════════════════════
    // WIDGET CSS — Shadow DOM içine inject edilecek
    // ═══════════════════════════════════════════════════════════
    const WIDGET_CSS = `
        /* Font Awesome, _render() içinde Shadow DOM'a <link> ile inject ediliyor */


        *, *::before, *::after {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        :host {
            all: initial;
            font-family: 'Segoe UI', 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', Tahoma, Geneva, Verdana, sans-serif;
        }

        /* ── Floating Action Button ── */
        #rcw-toggle-btn {
            position: fixed;
            bottom: 25px;
            right: 25px;
            width: 65px;
            height: 65px;
            border-radius: 50%;
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            border: none;
            font-size: 28px;
            cursor: pointer;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.25);
            transition: transform 0.3s ease, box-shadow 0.3s ease;
            z-index: 2147483640;
            display: flex;
            align-items: center;
            justify-content: center;
        }

        #rcw-toggle-btn:hover {
            transform: scale(1.1);
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
        }

        /* ── Chat Paneli ── */
        #rcw-panel {
            position: fixed;
            bottom: 105px;
            right: 25px;
            width: 380px;
            max-width: calc(100vw - 40px);
            height: 550px;
            max-height: calc(100vh - 130px);
            background-color: #ffffff;
            border-radius: 16px;
            box-shadow: 0 10px 40px rgba(0, 0, 0, 0.18);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            z-index: 2147483639;
            transform-origin: bottom right;
            transition: transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.3s ease;
            border: 1px solid #eaeaea;
        }

        #rcw-panel.rcw-hidden {
            transform: scale(0.6) translateY(50px);
            opacity: 0;
            pointer-events: none;
        }

        /* ── Header ── */
        .rcw-header {
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            padding: 16px 20px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-shrink: 0;
        }

        .rcw-header-info {
            display: flex;
            align-items: center;
            gap: 12px;
            font-weight: 600;
            font-size: 16px;
        }

        .rcw-header-actions {
            display: flex;
            gap: 15px;
        }

        .rcw-header-actions button {
            background: transparent;
            border: none;
            color: white;
            cursor: pointer;
            font-size: 18px;
            transition: opacity 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0;
        }

        .rcw-header-actions button:hover { opacity: 0.7; }

        /* ── Ekran Geçiş Sistemi ── */
        .rcw-screen {
            display: flex;
            flex-direction: column;
            flex: 1;
            overflow: hidden;
            transition: opacity 0.25s ease, transform 0.25s ease;
            min-height: 0;
        }

        .rcw-screen.rcw-hidden { display: none; }

        /* ── FAQ Ekranı ── */
        .rcw-faq-intro {
            padding: 24px 20px 16px;
            text-align: center;
            background: linear-gradient(180deg, #f0eeff 0%, #f7f9fa 100%);
            border-bottom: 1px solid #eaeaea;
            flex-shrink: 0;
        }

        .rcw-faq-intro-icon {
            font-size: 36px;
            color: #4e4376;
            margin-bottom: 10px;
            display: block;
        }

        .rcw-faq-intro-title {
            font-size: 15px;
            font-weight: 700;
            color: #2b2b2b;
            margin-bottom: 4px;
        }

        .rcw-faq-intro-subtitle {
            font-size: 12.5px;
            color: #888;
        }

        .rcw-faq-list {
            flex: 1;
            overflow-y: auto;
            padding: 10px 0;
            background: #f7f9fa;
        }

        .rcw-faq-item {
            border-bottom: 1px solid #ebebeb;
            overflow: hidden;
        }

        .rcw-faq-item-question {
            width: 100%;
            background: white;
            border: none;
            padding: 14px 20px;
            text-align: left;
            font-size: 13.5px;
            font-weight: 600;
            color: #2b2b2b;
            cursor: pointer;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            transition: background-color 0.18s;
            font-family: inherit;
        }

        .rcw-faq-item-question:hover {
            background-color: #f3f0ff;
            color: #4e4376;
        }

        .rcw-faq-chevron {
            font-size: 11px;
            color: #aaa;
            flex-shrink: 0;
            transition: transform 0.25s ease;
        }

        .rcw-faq-item.open .rcw-faq-item-question {
            color: #4e4376;
            background-color: #f3f0ff;
        }

        .rcw-faq-item.open .rcw-faq-chevron {
            transform: rotate(180deg);
            color: #4e4376;
        }

        .rcw-faq-item-answer {
            max-height: 0;
            overflow: hidden;
            transition: max-height 0.3s ease, padding 0.25s ease;
            background-color: #fdfcff;
            font-size: 13px;
            color: #444;
            line-height: 1.6;
            padding: 0 20px;
            border-left: 3px solid #4e4376;
        }

        .rcw-faq-item.open .rcw-faq-item-answer {
            max-height: 300px;
            padding: 12px 20px;
        }

        .rcw-faq-not-found {
            padding: 16px 16px 20px;
            background: white;
            border-top: 1px solid #eee;
            display: flex;
            justify-content: center;
            flex-shrink: 0;
        }

        .rcw-go-to-chat-btn {
            width: 100%;
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            border: none;
            padding: 13px 20px;
            border-radius: 12px;
            font-size: 13.5px;
            font-weight: 600;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            transition: opacity 0.2s, transform 0.2s;
            box-shadow: 0 3px 12px rgba(78, 67, 118, 0.3);
            font-family: inherit;
        }

        .rcw-go-to-chat-btn:hover {
            opacity: 0.9;
            transform: translateY(-1px);
        }

        /* ── Chat Ekranı ── */
        .rcw-chat-back-bar {
            background: #f7f9fa;
            border-bottom: 1px solid #eee;
            padding: 8px 14px;
            flex-shrink: 0;
        }

        .rcw-back-to-faq-btn {
            background: none;
            border: none;
            color: #4e4376;
            font-size: 12.5px;
            font-weight: 600;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 7px;
            padding: 4px 6px;
            border-radius: 6px;
            transition: background 0.18s;
            font-family: inherit;
        }

        .rcw-back-to-faq-btn:hover { background: #eee8ff; }

        .rcw-messages {
            flex: 1;
            padding: 15px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 12px;
            background-color: #f7f9fa;
            min-height: 0;
        }

        /* ── Mesaj Balonları ── */
        .rcw-message {
            max-width: 85%;
            display: flex;
            flex-direction: column;
            animation: rcwFadeIn 0.3s ease forwards;
        }

        @keyframes rcwFadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to   { opacity: 1; transform: translateY(0); }
        }

        .rcw-message-content {
            padding: 12px 16px;
            border-radius: 18px;
            font-size: 14.5px;
            line-height: 1.5;
            word-wrap: break-word;
        }

        .rcw-user-message { align-self: flex-end; }

        .rcw-user-message .rcw-message-content {
            background-color: #4e4376;
            color: white;
            border-bottom-right-radius: 4px;
        }

        .rcw-bot-message { align-self: flex-start; }

        .rcw-bot-message .rcw-message-content {
            background-color: #ffffff;
            color: #333;
            border: 1px solid #e0e0e0;
            border-bottom-left-radius: 4px;
            box-shadow: 0 2px 5px rgba(0,0,0,0.02);
        }

        /* Markdown içerik stilleri */
        .rcw-bot-message .rcw-message-content p { margin-bottom: 10px; }
        .rcw-bot-message .rcw-message-content p:last-child { margin-bottom: 0; }
        .rcw-bot-message .rcw-message-content strong { color: #222; }
        .rcw-bot-message .rcw-message-content a { color: #2b5876; text-decoration: none; }
        .rcw-bot-message .rcw-message-content a:hover { text-decoration: underline; }
        .rcw-bot-message .rcw-message-content ul,
        .rcw-bot-message .rcw-message-content ol { padding-left: 20px; margin-bottom: 10px; }
        .rcw-bot-message .rcw-message-content code {
            background-color: rgba(0,0,0,0.05);
            padding: 2px 4px;
            border-radius: 4px;
            font-family: monospace;
        }
        .rcw-bot-message .rcw-message-content pre {
            background-color: #2b2b2b;
            color: #f8f8f2;
            padding: 12px;
            border-radius: 8px;
            overflow-x: auto;
            margin-bottom: 10px;
        }
        .rcw-bot-message .rcw-message-content pre code { background-color: transparent; padding: 0; }

        .rcw-system-message { align-self: center; max-width: 90%; }
        .rcw-system-message .rcw-message-content {
            background-color: transparent;
            color: #888;
            font-size: 12px;
            font-style: italic;
            text-align: center;
            padding: 5px;
            border: none;
            box-shadow: none;
        }

        /* ── Typing Indicator ── */
        .rcw-typing-indicator {
            display: flex;
            gap: 5px;
            padding: 12px 16px;
            background-color: #ffffff;
            border: 1px solid #e0e0e0;
            border-radius: 18px;
            border-bottom-left-radius: 4px;
            align-self: flex-start;
            width: fit-content;
            box-shadow: 0 2px 5px rgba(0,0,0,0.02);
            animation: rcwFadeIn 0.3s ease forwards;
        }

        .rcw-typing-dot {
            width: 8px;
            height: 8px;
            background-color: #a0a0a0;
            border-radius: 50%;
            animation: rcwTyping 1.4s infinite ease-in-out both;
        }

        .rcw-typing-dot:nth-child(1) { animation-delay: -0.32s; }
        .rcw-typing-dot:nth-child(2) { animation-delay: -0.16s; }
        .rcw-typing-dot:nth-child(3) { animation-delay: 0s; }

        @keyframes rcwTyping {
            0%, 80%, 100% { transform: scale(0); }
            40%           { transform: scale(1); }
        }

        /* ── Input Alanı ── */
        .rcw-input-area {
            display: flex;
            padding: 15px;
            background-color: white;
            border-top: 1px solid #eee;
            gap: 12px;
            align-items: center;
            flex-shrink: 0;
        }

        .rcw-input-area input {
            flex: 1;
            padding: 12px 18px;
            border: 1px solid #ddd;
            border-radius: 25px;
            outline: none;
            font-size: 14px;
            background-color: #f9f9f9;
            transition: border-color 0.2s, background-color 0.2s;
            font-family: inherit;
            color: #333;
        }

        .rcw-input-area input:focus {
            border-color: #4e4376;
            background-color: #ffffff;
        }

        .rcw-input-area input::placeholder { color: #aaa; }

        .rcw-send-btn {
            background-color: #4e4376;
            color: white;
            border: none;
            width: 45px;
            height: 45px;
            border-radius: 50%;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 16px;
            transition: background-color 0.2s, transform 0.2s;
            flex-shrink: 0;
        }

        .rcw-send-btn:hover {
            background-color: #2b5876;
            transform: scale(1.05);
        }

        .rcw-char-counter {
            flex-shrink: 0;
            align-self: center;
            font-size: 0.70rem;
            color: #bbb;
            padding: 0 4px;
            background: transparent;
            white-space: nowrap;
            line-height: 1;
            user-select: none;
        }

        /* ── Ayarlar Modali ── */
        #rcw-settings-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(3px);
            z-index: 2147483647;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            transition: opacity 0.2s;
        }

        #rcw-settings-overlay.rcw-hidden { display: none; }

        .rcw-settings-modal {
            background: white;
            border-radius: 18px;
            width: 100%;
            max-width: 430px;
            max-height: 85vh;
            overflow-y: auto;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
            animation: rcwModalSlideIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }

        @keyframes rcwModalSlideIn {
            from { opacity: 0; transform: scale(0.9) translateY(20px); }
            to   { opacity: 1; transform: scale(1) translateY(0); }
        }

        .rcw-settings-header {
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            padding: 18px 22px;
            border-radius: 18px 18px 0 0;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .rcw-settings-header h2 {
            font-size: 16px;
            font-weight: 700;
            display: flex;
            align-items: center;
            gap: 10px;
            margin: 0;
        }

        .rcw-settings-close-btn {
            background: rgba(255,255,255,0.2);
            border: none;
            color: white;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.2s;
        }

        .rcw-settings-close-btn:hover { background: rgba(255,255,255,0.35); }

        .rcw-settings-add-form {
            padding: 20px 22px 16px;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }

        .rcw-settings-add-form h3 {
            font-size: 13px;
            font-weight: 700;
            color: #555;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 4px;
        }

        .rcw-settings-add-form input,
        .rcw-settings-add-form textarea {
            border: 1.5px solid #e0e0e0;
            border-radius: 10px;
            padding: 11px 14px;
            font-size: 13.5px;
            font-family: inherit;
            resize: vertical;
            outline: none;
            transition: border-color 0.2s;
            color: #333;
            background: white;
        }

        .rcw-settings-add-form input:focus,
        .rcw-settings-add-form textarea:focus { border-color: #4e4376; }

        .rcw-settings-add-btn {
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            border: none;
            padding: 11px 18px;
            border-radius: 10px;
            font-size: 13.5px;
            font-weight: 600;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            transition: opacity 0.2s;
            font-family: inherit;
        }

        .rcw-settings-add-btn:hover { opacity: 0.88; }

        .rcw-settings-divider { height: 1px; background: #f0f0f0; margin: 0 22px; }

        .rcw-settings-list-header {
            padding: 14px 22px 8px;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .rcw-settings-list-header h3 {
            font-size: 13px;
            font-weight: 700;
            color: #555;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin: 0;
        }

        .rcw-faq-count-badge {
            background: #ede9ff;
            color: #4e4376;
            font-size: 11.5px;
            font-weight: 700;
            padding: 3px 10px;
            border-radius: 20px;
        }

        .rcw-settings-faq-list {
            padding: 0 22px 20px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .rcw-settings-faq-item {
            background: #f9f9f9;
            border: 1px solid #ebebeb;
            border-radius: 10px;
            padding: 11px 14px;
            display: flex;
            align-items: flex-start;
            gap: 10px;
        }

        .rcw-settings-faq-item-text {
            flex: 1;
            font-size: 13px;
            color: #333;
            font-weight: 500;
            line-height: 1.4;
        }

        .rcw-settings-faq-actions { display: flex; gap: 4px; flex-shrink: 0; }

        .rcw-settings-faq-edit-btn,
        .rcw-settings-faq-delete-btn {
            background: none;
            border: none;
            cursor: pointer;
            font-size: 15px;
            padding: 2px 4px;
            border-radius: 5px;
            transition: color 0.2s, background 0.2s;
        }

        .rcw-settings-faq-edit-btn { color: #888; }
        .rcw-settings-faq-edit-btn:hover { color: #4e4376; background: #f0eeff; }
        .rcw-settings-faq-delete-btn { color: #ccc; }
        .rcw-settings-faq-delete-btn:hover { color: #e74c3c; background: #fff0f0; }

        .rcw-settings-empty-state {
            text-align: center;
            color: #bbb;
            font-size: 13px;
            padding: 16px 0;
        }

        /* ── PDF Yönetim Modali ── */
        #rcw-pdf-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(3px);
            z-index: 2147483647;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            transition: opacity 0.2s;
        }

        #rcw-pdf-overlay.rcw-hidden { display: none; }

        .rcw-pdf-modal {
            background: white;
            border-radius: 18px;
            width: 100%;
            max-width: 430px;
            max-height: 80vh;
            display: flex;
            flex-direction: column;
            overflow: hidden;
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
            animation: rcwModalSlideIn 0.25s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }

        .rcw-pdf-modal-header {
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            padding: 18px 22px;
            border-radius: 18px 18px 0 0;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-shrink: 0;
        }

        .rcw-pdf-modal-header h2 {
            font-size: 16px;
            font-weight: 700;
            display: flex;
            align-items: center;
            gap: 10px;
            margin: 0;
        }

        .rcw-pdf-modal-close {
            background: rgba(255,255,255,0.2);
            border: none;
            color: white;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.2s;
        }

        .rcw-pdf-modal-close:hover { background: rgba(255,255,255,0.35); }

        .rcw-pdf-modal-body {
            flex: 1;
            overflow-y: auto;
            min-height: 0;
        }

        .rcw-pdf-list-header {
            padding: 14px 22px 8px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-shrink: 0;
        }

        .rcw-pdf-list-header h3 {
            font-size: 13px;
            font-weight: 700;
            color: #555;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin: 0;
        }

        .rcw-pdf-count-badge {
            background: #ede9ff;
            color: #4e4376;
            font-size: 11.5px;
            font-weight: 700;
            padding: 3px 10px;
            border-radius: 20px;
        }

        .rcw-pdf-list {
            padding: 0 22px 8px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .rcw-pdf-item {
            background: #f9f9f9;
            border: 1px solid #ebebeb;
            border-radius: 12px;
            padding: 12px 16px;
            display: flex;
            align-items: center;
            gap: 12px;
            transition: border-color 0.2s, background 0.2s;
        }

        .rcw-pdf-item:hover {
            border-color: #c5baff;
            background: #faf8ff;
        }

        .rcw-pdf-item-emoji {
            font-size: 24px;
            flex-shrink: 0;
            width: 40px;
            height: 40px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: white;
            border-radius: 10px;
            border: 1px solid #e8e8e8;
            box-shadow: 0 1px 4px rgba(0,0,0,0.06);
        }

        .rcw-pdf-item-info {
            flex: 1;
            min-width: 0;
        }

        .rcw-pdf-item-label {
            font-size: 13.5px;
            font-weight: 700;
            color: #2b2b2b;
            margin-bottom: 3px;
        }

        .rcw-pdf-item-filename {
            font-size: 11.5px;
            color: #999;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .rcw-pdf-delete-btn {
            background: none;
            border: none;
            cursor: pointer;
            color: #ccc;
            font-size: 16px;
            padding: 4px 6px;
            border-radius: 8px;
            transition: color 0.2s, background 0.2s;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
        }

        .rcw-pdf-delete-btn:hover {
            color: #e74c3c;
            background: #fff0f0;
        }

        .rcw-pdf-delete-btn:disabled {
            opacity: 0.4;
            cursor: not-allowed;
        }

        .rcw-pdf-loading {
            text-align: center;
            padding: 28px;
            color: #aaa;
            font-size: 13px;
        }

        .rcw-pdf-loading-spinner {
            width: 28px;
            height: 28px;
            border: 3px solid #ebebeb;
            border-top-color: #4e4376;
            border-radius: 50%;
            animation: rcwSpin 0.8s linear infinite;
            margin: 0 auto 10px;
        }

        @keyframes rcwSpin {
            to { transform: rotate(360deg); }
        }

        .rcw-pdf-empty {
            text-align: center;
            color: #bbb;
            font-size: 13px;
            padding: 28px 16px;
        }

        .rcw-pdf-modal-footer {
            padding: 14px 22px 18px;
            border-top: 1px solid #f0f0f0;
            flex-shrink: 0;
        }

        .rcw-pdf-upload-btn {
            width: 100%;
            background: linear-gradient(135deg, #2b5876 0%, #4e4376 100%);
            color: white;
            border: none;
            padding: 13px 20px;
            border-radius: 12px;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            transition: opacity 0.2s, transform 0.15s;
            box-shadow: 0 3px 12px rgba(78, 67, 118, 0.3);
            font-family: inherit;
        }

        .rcw-pdf-upload-btn:hover {
            opacity: 0.9;
            transform: translateY(-1px);
        }

        .rcw-pdf-upload-btn:disabled {
            opacity: 0.6;
            cursor: not-allowed;
            transform: none;
        }

        /* ══════════════════════════════════════════════
           MOBİL UYUMLULUK — @media (max-width: 600px)
           Shadow DOM içinde olduğu için bu kural seti
           yalnızca bu widget'a etki eder.
           ══════════════════════════════════════════════ */
        @media (max-width: 768px) {

            /* Tüm mesaj ve input alanlarında boşluk bug'ını ezici (nuclear) çözüm */
            .rcw-message,
            .rcw-message-content,
            .rcw-message-content p,
            .rcw-message-content li,
            .rcw-message-content span,
            .rcw-message-content ul,
            .chat-message, 
            .chat-message p, 
            .chat-message li, 
            .chat-message span, 
            .chat-message ul,
            .rcw-input-area input,
            input[type="text"], 
            textarea, 
            .chatbot-input {
                text-align: left !important;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
            }

            /* SSS (FAQ) cevap alanı içerisindeki metin ve sayı kırılma/boşluk bug'ı çözümü */
            .rcw-faq-item-question,
            .rcw-faq-item-answer,
            .rcw-faq-item-answer p,
            .rcw-faq-intro-title,
            .rcw-faq-intro-subtitle,
            .faq-answer, 
            .faq-answer p, 
            .faq-content, 
            .accordion-content {
                text-align: left !important;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
                word-break: normal !important;
                white-space: normal !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif !important;
            }

            /* ── FAB: Panel kapalıyken görünür, JS tarafından yönetilir ── */
            #rcw-toggle-btn {
                bottom: 16px;
                right: 16px;
                width: 56px;
                height: 56px;
                font-size: 24px;
            }

            /* ── Panel: Tam ekran, dvh ile klavye farkındalığı ── */
            /* 100dvh = Dynamic Viewport Height: klavye açılınca otomatik küçülür */
            #rcw-panel {
                bottom: 0;
                right: 0;
                left: 0;
                width: 100%;
                max-width: 100%;
                height: 100dvh;
                max-height: 100dvh;
                border-radius: 16px 16px 0 0;
                /* Flex column: header sabit üstte, mesajlar büyür, input sabit altta */
                display: flex;
                flex-direction: column;
            }

            /* ── İç ekranlar flex column ile büyür ── */
            .rcw-screen {
                flex: 1;
                display: flex;
                flex-direction: column;
                min-height: 0;   /* overflow: hidden ile çakışmayı önler */
            }

            /* ── Mesaj alanı kalan tüm alanı kaplar ve kaydırılabilir ── */
            .rcw-messages {
                flex: 1;
                overflow-y: auto;
                -webkit-overflow-scrolling: touch;
                padding: 10px 12px;
                gap: 8px;
                min-height: 0;
            }

            /* ── FAQ listesi de büyür ── */
            .rcw-faq-list {
                flex: 1;
                overflow-y: auto;
                -webkit-overflow-scrolling: touch;
            }

            /* ── Input alanı en alta yapışır, klavyeyle birlikte ── */
            .rcw-input-area {
                flex-shrink: 0;
                padding: 10px 12px;
                gap: 8px;
            }

            /* Header kompakt */
            .rcw-header {
                padding: 12px 16px;
            }
            .rcw-header-info {
                font-size: 14px;
                gap: 10px;
            }
            .rcw-header-actions {
                gap: 10px;
            }
            .rcw-header-actions button {
                font-size: 16px;
            }

            /* ── FAQ intro: boşluklar + typography düzeltme ── */
            .rcw-faq-intro {
                padding: 14px 16px 10px;
                flex-shrink: 0;
            }
            .rcw-faq-intro-icon {
                font-size: 28px;
                margin-bottom: 6px;
            }
            /* Başlık: ortala, iOS justify gerilemesini önle */
            .rcw-faq-intro-title {
                font-size: 13.5px;
                text-align: center !important;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
            }
            .rcw-faq-intro-subtitle {
                font-size: 12px;
                text-align: center !important;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
            }

            /* ── FAQ liste öğeleri: sola hizalı, boşluklar normal ── */
            .rcw-faq-item-question {
                padding: 12px 16px;
                font-size: 13px;
                text-align: left !important;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
            }
            .rcw-faq-item-answer {
                text-align: left !important;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
            }
            .rcw-faq-item.open .rcw-faq-item-answer {
                padding: 10px 16px;
            }

            /* "Aradığımı bulamadım" butonu */
            .rcw-faq-not-found {
                padding: 12px 14px 14px;
            }
            .rcw-go-to-chat-btn {
                padding: 11px 16px;
                font-size: 13px;
            }

            /* ── Chat mesaj balonları ── */
            .rcw-message-content {
                padding: 10px 13px;
                font-size: 13.5px;
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
            }
            .rcw-message {
                max-width: 90%;
            }

            /* Geri dön barı */
            .rcw-chat-back-bar {
                padding: 6px 12px;
            }

            /* ── Input alanı: iOS zoom koruması + boşluk düzeltmesi ── */
            .rcw-input-area {
                /* input + sayaç + gönder butonu aynı satırda kalır */
                flex-wrap: nowrap;
                align-items: center;
            }
            .rcw-input-area input {
                padding: 10px 12px;
                font-size: 16px;        /* iOS'ta otomatik zoom'u önler */
                word-spacing: 0px !important;
                letter-spacing: 0px !important;
                text-align: left !important;
            }
            .rcw-send-btn {
                width: 40px;
                height: 40px;
                font-size: 14px;
            }
            /* Harf sayacı: input satırına dahil, sağa hizalı küçük etiket */
            .rcw-char-counter {
                /* Ayrı satır yerine input row'un içinde sağda duracak */
                flex-shrink: 0;
                order: 2;               /* send butonundan önce */
                background: transparent;
                padding: 0 6px;
                font-size: 0.65rem;
                color: #bbb;
                white-space: nowrap;
                line-height: 1;
                align-self: center;
            }

            /* Modaller: klavye açılınca küçülmeli → statik vh */
            .rcw-settings-modal,
            .rcw-pdf-modal {
                max-width: 100%;
                border-radius: 20px 20px 0 0;
                max-height: 80vh;
            }
            #rcw-settings-overlay,
            #rcw-pdf-overlay {
                align-items: flex-end;
                padding: 0;
            }
            .rcw-settings-add-form {
                padding: 16px 16px 12px;
            }
            .rcw-settings-faq-list {
                padding: 0 16px 16px;
            }
            .rcw-settings-list-header {
                padding: 12px 16px 6px;
            }
            .rcw-pdf-list {
                padding: 0 16px 8px;
            }
            .rcw-pdf-modal-footer {
                padding: 12px 16px 16px;
            }
        }
    `;

    // ═══════════════════════════════════════════════════════════
    // WIDGET HTML TEMPLATE
    // ═══════════════════════════════════════════════════════════
    const WIDGET_HTML = `
        <!-- Floating Toggle Button -->
        <button id="rcw-toggle-btn" title="Chatbot'u Aç/Kapat" aria-label="Chatbot'u Aç/Kapat">
            <i class="fa-solid fa-comment-dots"></i>
        </button>

        <!-- Chat Paneli -->
        <div id="rcw-panel" class="rcw-hidden" role="dialog" aria-label="Chatbot Paneli">

            <div class="rcw-header">
                <div class="rcw-header-info">
                    <i class="fa-solid fa-robot"></i>
                    <span>DIGIKOSTU Erasmus</span>
                </div>
                <div class="rcw-header-actions">
                    <input type="file" id="rcw-pdf-input" accept=".pdf" style="display:none;" aria-hidden="true">
                    <button id="rcw-upload-btn" title="PDF Yükle" aria-label="PDF Yükle">
                        <i class="fa-solid fa-paperclip"></i>
                    </button>
                    <button id="rcw-settings-btn" title="FAQ Ayarları" aria-label="FAQ Ayarları">
                        <i class="fa-solid fa-gear"></i>
                    </button>
                    <button id="rcw-close-btn" title="Pencereyi Kapat" aria-label="Pencereyi Kapat">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>

            <!-- EKRAN 1: FAQ -->
            <div id="rcw-faq-screen" class="rcw-screen">
                <div class="rcw-faq-intro">
                    <i class="fa-solid fa-circle-question rcw-faq-intro-icon"></i>
                    <p class="rcw-faq-intro-title">Size nasıl yardımcı olabilirim?</p>
                    <p class="rcw-faq-intro-subtitle">Aşağıdaki sık sorulan sorulara göz atın.</p>
                </div>
                <div id="rcw-faq-list" class="rcw-faq-list"></div>
                <div class="rcw-faq-not-found">
                    <button id="rcw-go-to-chat-btn" class="rcw-go-to-chat-btn">
                        <i class="fa-solid fa-comment-dots"></i>
                        Aradığımı bulamadım
                        <i class="fa-solid fa-arrow-right" style="margin-left:auto;font-size:12px;"></i>
                    </button>
                </div>
            </div>

            <!-- EKRAN 2: Chat -->
            <div id="rcw-chat-screen" class="rcw-screen rcw-hidden">
                <div class="rcw-chat-back-bar">
                    <button id="rcw-back-btn" class="rcw-back-to-faq-btn">
                        <i class="fa-solid fa-arrow-left"></i>
                        Sık sorulan sorulara dön
                    </button>
                </div>
                <div id="rcw-messages" class="rcw-messages" role="log" aria-live="polite">
                    <div class="rcw-message rcw-bot-message">
                        <div class="rcw-message-content">
                            Merhaba! Size yardımcı olmak için buradayım. Erasmus hakkında merak ettiğiniz her şeyi sorabilirsiniz.
                        </div>
                    </div>
                </div>
                <div class="rcw-input-area">
                    <input type="text" id="rcw-chat-input" placeholder="Bir soru sorun..." autocomplete="off" maxlength="200" aria-label="Soru girin">
                    <div class="rcw-char-counter"><span id="rcw-char-count">0</span>/200</div>
                    <button id="rcw-send-btn" class="rcw-send-btn" title="Gönder" aria-label="Mesajı Gönder">
                        <i class="fa-solid fa-paper-plane"></i>
                    </button>
                </div>
            </div>
        </div>

        <!-- Ayarlar Modali -->
        <div id="rcw-settings-overlay" class="rcw-hidden" role="dialog" aria-modal="true" aria-label="FAQ Ayarları">
            <div class="rcw-settings-modal">
                <div class="rcw-settings-header">
                    <h2><i class="fa-solid fa-gear"></i> FAQ Ayarları</h2>
                    <button id="rcw-close-settings-btn" class="rcw-settings-close-btn" aria-label="Kapat">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="rcw-settings-add-form">
                    <h3>Yeni Soru Ekle</h3>
                    <input type="text" id="rcw-new-question" placeholder="Soru metni..." maxlength="150" aria-label="Yeni soru">
                    <textarea id="rcw-new-answer" placeholder="Cevap metni..." maxlength="800" rows="3" aria-label="Cevap metni"></textarea>
                    <button id="rcw-add-faq-btn" class="rcw-settings-add-btn">
                        <i class="fa-solid fa-plus"></i> Ekle
                    </button>
                </div>
                <div class="rcw-settings-divider"></div>
                <div class="rcw-settings-list-header">
                    <h3>Mevcut Sorular</h3>
                    <span id="rcw-faq-count" class="rcw-faq-count-badge">0 soru</span>
                </div>
                <div id="rcw-settings-faq-list" class="rcw-settings-faq-list"></div>
            </div>
        </div>

        <!-- PDF Yönetim Modali -->
        <div id="rcw-pdf-overlay" class="rcw-hidden" role="dialog" aria-modal="true" aria-label="PDF Belge Yönetimi">
            <div class="rcw-pdf-modal">
                <div class="rcw-pdf-modal-header">
                    <h2><i class="fa-solid fa-file-pdf"></i> PDF Belge Yönetimi</h2>
                    <button id="rcw-close-pdf-btn" class="rcw-pdf-modal-close" aria-label="Kapat">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="rcw-pdf-modal-body">
                    <div class="rcw-pdf-list-header">
                        <h3>Yüklü Belgeler</h3>
                        <span id="rcw-pdf-count" class="rcw-pdf-count-badge">⏳</span>
                    </div>
                    <div id="rcw-pdf-list" class="rcw-pdf-list">
                        <div class="rcw-pdf-loading">
                            <div class="rcw-pdf-loading-spinner"></div>
                            Belgeler yükleniyor...
                        </div>
                    </div>
                </div>
                <div class="rcw-pdf-modal-footer">
                    <button id="rcw-pdf-upload-trigger" class="rcw-pdf-upload-btn">
                        <i class="fa-solid fa-cloud-arrow-up"></i>
                        Yeni PDF Yükle
                    </button>
                </div>
            </div>
        </div>
    `;

    // ═══════════════════════════════════════════════════════════
    // CUSTOM ELEMENT — Shadow DOM ile izole widget
    // ═══════════════════════════════════════════════════════════
    class RagChatbotWidget extends HTMLElement {
        constructor() {
            super();
            this._shadow = this.attachShadow({ mode: 'open' });
            this._config = { apiUrl: 'http://localhost:8000', botType: 'genel' };
            this._chatHistory = [];
            this._sessionId = this._generateSessionId();
            this._typingEl = null;
            this._editingFaqId = null;
            this._faqData = [];
            this._MAX_CHARS = 200;

            this._DEFAULT_FAQ = [
                { id: 'faq-1', soru: "Erasmus'a kimler başvurabilir?", cevap: 'Erasmus programına; kayıtlı olduğu yükseköğretim kurumunun aktif öğrencisi olan, en az bir yıl lisans eğitimini tamamlamış ve kurumun belirlediği not ortalamasını karşılayan öğrenciler başvurabilir.' },
                { id: 'faq-2', soru: 'Hibe miktarı ne kadar?', cevap: 'Hibe miktarı gidilen ülkenin yaşam pahalılığına göre 3 gruba ayrılır. Grup 1 ülkelerde aylık 600–800 €, Grup 2 ülkelerde 500–700 €, Grup 3 ülkelerde ise 400–600 € civarındadır.' },
                { id: 'faq-3', soru: 'Başvuru için hangi belgeler gerekli?', cevap: 'Genellikle istenen belgeler: başvuru formu, transkript, dil yeterlilik belgesi (TOEFL, YDS vb.), motivasyon mektubu, referans mektubu ve nüfus cüzdanı fotokopisi.' },
                { id: 'faq-4', soru: 'Hibe kesilirse ne olur?', cevap: 'Başarısızlık veya erken dönüş durumunda ödenen hibe kısmen ya da tamamen iade edilebilir. Zorunlu nedenlerle dönen öğrenciler için istisnai değerlendirme yapılabilir.' },
                { id: 'faq-5', soru: 'Yurda döndükten sonra ne yapmalıyım?', cevap: 'Dönüşünüzden itibaren genellikle 30 gün içinde transkript, katılım sertifikası ve varsa staj değerlendirme formunu koordinatörlüğünüze teslim etmeniz gerekmektedir.' }
            ];
        }

        // Dış konfigürasyon ataması
        setConfig(cfg) {
            this._config = Object.assign({}, this._config, cfg);
        }

        connectedCallback() {
            this._render();
            this._bindElements();
            this._faqData = this._loadFaq();
            this._renderFaqList();
        }

        // ── Render ──
        _render() {
            // Font Awesome'ı Shadow DOM içine <link> olarak ekle.
            // Shadow DOM dışarıdaki CSS'i göremez; @import çalışmaz,
            // bu yüzden doğrudan shadow root'a <link> ekliyoruz.
            const faLink = document.createElement('link');
            faLink.rel = 'stylesheet';
            faLink.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
            faLink.crossOrigin = 'anonymous';
            faLink.referrerPolicy = 'no-referrer';

            const style = document.createElement('style');
            style.textContent = WIDGET_CSS;

            const wrapper = document.createElement('div');
            wrapper.innerHTML = WIDGET_HTML;

            this._shadow.appendChild(faLink);
            this._shadow.appendChild(style);
            // Tüm child node'ları ekle
            Array.from(wrapper.childNodes).forEach(node => this._shadow.appendChild(node));
        }


        // ── DOM ref bağlama ──
        _bindElements() {
            const s = this._shadow;
            this._toggleBtn        = s.getElementById('rcw-toggle-btn');
            this._closeBtn         = s.getElementById('rcw-close-btn');
            this._panel            = s.getElementById('rcw-panel');
            this._faqScreen        = s.getElementById('rcw-faq-screen');
            this._chatScreen       = s.getElementById('rcw-chat-screen');
            this._faqListEl        = s.getElementById('rcw-faq-list');
            this._goToChatBtn      = s.getElementById('rcw-go-to-chat-btn');
            this._backBtn          = s.getElementById('rcw-back-btn');
            this._messagesEl       = s.getElementById('rcw-messages');
            this._chatInput        = s.getElementById('rcw-chat-input');
            this._sendBtn          = s.getElementById('rcw-send-btn');
            this._charCountEl      = s.getElementById('rcw-char-count');
            this._uploadBtn         = s.getElementById('rcw-upload-btn');
            this._fileInput         = s.getElementById('rcw-pdf-input');
            this._settingsBtn       = s.getElementById('rcw-settings-btn');
            this._settingsOverlay   = s.getElementById('rcw-settings-overlay');
            this._closeSettingsBtn  = s.getElementById('rcw-close-settings-btn');
            this._addFaqBtn         = s.getElementById('rcw-add-faq-btn');
            this._newQuestionInput  = s.getElementById('rcw-new-question');
            this._newAnswerInput    = s.getElementById('rcw-new-answer');
            this._settingsFaqList   = s.getElementById('rcw-settings-faq-list');
            this._faqCountBadge     = s.getElementById('rcw-faq-count');
            // PDF Yönetim Modali elemanları
            this._pdfOverlay        = s.getElementById('rcw-pdf-overlay');
            this._closePdfBtn       = s.getElementById('rcw-close-pdf-btn');
            this._pdfList           = s.getElementById('rcw-pdf-list');
            this._pdfCountBadge     = s.getElementById('rcw-pdf-count');
            this._pdfUploadTrigger  = s.getElementById('rcw-pdf-upload-trigger');

            // Admin veya koordinatör değilse yetkili butonlarını gizle
            if (this._config.isAdmin !== true && this._config.isAdmin !== 'true') {
                if (this._uploadBtn) this._uploadBtn.style.display = 'none';
                if (this._settingsBtn) this._settingsBtn.style.display = 'none';
                if (this._fileInput) this._fileInput.style.display = 'none';
            }

            this._attachEvents();
        }

        // ── Olaylar ──
        _attachEvents() {
            this._toggleBtn.addEventListener('click', () => this._togglePanel());
            this._closeBtn.addEventListener('click', () => this._togglePanel());
            this._goToChatBtn.addEventListener('click', () => this._showChatScreen());
            this._backBtn.addEventListener('click', () => this._showFaqScreen());

            this._chatInput.addEventListener('input', () => {
                const len = this._chatInput.value.length;
                this._charCountEl.textContent = len;
                this._charCountEl.style.color = len >= this._MAX_CHARS * 0.9 ? '#ff6b6b' : '#bbb';
            });

            this._sendBtn.addEventListener('click', () => this._sendMessage());
            this._chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') this._sendMessage(); });

            // Upload butonu → artık dosya seçici değil PDF Yönetim Modalını açar
            this._uploadBtn.addEventListener('click', () => this._openPdfManager());
            // PDF Yönetim Modali içindeki "Yeni PDF Yükle" butonu → dosya seçici
            this._pdfUploadTrigger.addEventListener('click', () => this._fileInput.click());
            this._fileInput.addEventListener('change', (e) => this._handlePdfUpload(e));
            // PDF Modali kapatma
            this._closePdfBtn.addEventListener('click', () => this._closePdfManager());
            this._pdfOverlay.addEventListener('click', (e) => { if (e.target === this._pdfOverlay) this._closePdfManager(); });

            this._settingsBtn.addEventListener('click', () => {
                this._renderSettingsList();
                this._settingsOverlay.classList.remove('rcw-hidden');
            });

            this._closeSettingsBtn.addEventListener('click', () => {
                this._settingsOverlay.classList.add('rcw-hidden');
                this._resetAddForm();
            });

            this._settingsOverlay.addEventListener('click', (e) => {
                if (e.target === this._settingsOverlay) {
                    this._settingsOverlay.classList.add('rcw-hidden');
                    this._resetAddForm();
                }
            });

            this._addFaqBtn.addEventListener('click', () => this._handleAddFaq());

            this._newQuestionInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); this._addFaqBtn.click(); }
            });
        }

        // ── Panel Aç/Kapat ──
        _togglePanel() {
            this._panel.classList.toggle('rcw-hidden');
            const isOpen = !this._panel.classList.contains('rcw-hidden');

            if (isOpen) {
                this._renderFaqList();
                this._showFaqScreen();
            }

            // Mobilde panel açıkken FAB'ı gizle (klavye ile üst üste binmeyi önler)
            // CSS sibling selector FAB'a ulaşamaz (panel'den önce geliyor), JS ile yapıyoruz
            if (window.matchMedia('(max-width: 768px)').matches) {
                this._toggleBtn.style.display = isOpen ? 'none' : '';
            }
        }

        // ── Ekran Geçişleri ──
        _showFaqScreen() {
            this._faqScreen.classList.remove('rcw-hidden');
            this._chatScreen.classList.add('rcw-hidden');
        }

        _showChatScreen() {
            this._chatScreen.classList.remove('rcw-hidden');
            this._faqScreen.classList.add('rcw-hidden');
            this._chatInput.focus();
        }

        // ── FAQ Render ──
        _renderFaqList() {
            this._faqListEl.innerHTML = '';

            if (this._faqData.length === 0) {
                this._faqListEl.innerHTML = '<p style="text-align:center;color:#bbb;padding:24px;font-size:13px;">Henüz soru eklenmedi.<br>⚙️ Ayarlardan ekleyebilirsiniz.</p>';
                return;
            }

            this._faqData.forEach((item) => {
                const wrapper = document.createElement('div');
                wrapper.className = 'rcw-faq-item';

                const questionBtn = document.createElement('button');
                questionBtn.className = 'rcw-faq-item-question';
                questionBtn.innerHTML = `
                    <span>${this._escapeHtml(item.soru)}</span>
                    <i class="fa-solid fa-chevron-down rcw-faq-chevron"></i>
                `;

                const answerDiv = document.createElement('div');
                answerDiv.className = 'rcw-faq-item-answer';
                answerDiv.textContent = item.cevap;

                questionBtn.addEventListener('click', () => {
                    const isOpen = wrapper.classList.contains('open');
                    this._shadow.querySelectorAll('.rcw-faq-item.open').forEach(el => el.classList.remove('open'));
                    if (!isOpen) wrapper.classList.add('open');
                });

                wrapper.appendChild(questionBtn);
                wrapper.appendChild(answerDiv);
                this._faqListEl.appendChild(wrapper);
            });
        }

        // ── Mesaj Ekleme ──
        _appendMessage(sender, text) {
            const msgDiv = document.createElement('div');
            msgDiv.className = `rcw-message rcw-${sender}-message`;

            const contentDiv = document.createElement('div');
            contentDiv.className = 'rcw-message-content';

            if (sender === 'bot') {
                // marked.js global window scope'ta erişilebilir
                if (window.marked) {
                    contentDiv.innerHTML = window.marked.parse(text);
                } else {
                    contentDiv.textContent = text;
                }
            } else {
                contentDiv.textContent = text;
            }

            msgDiv.appendChild(contentDiv);
            this._messagesEl.appendChild(msgDiv);
            this._scrollToBottom();
        }

        _scrollToBottom() {
            this._messagesEl.scrollTop = this._messagesEl.scrollHeight;
        }

        // ── Typing Indicator ──
        _showTyping() {
            this._typingEl = document.createElement('div');
            this._typingEl.className = 'rcw-typing-indicator';
            this._typingEl.innerHTML = '<div class="rcw-typing-dot"></div><div class="rcw-typing-dot"></div><div class="rcw-typing-dot"></div>';
            this._messagesEl.appendChild(this._typingEl);
            this._scrollToBottom();
        }

        _hideTyping() {
            if (this._typingEl) { this._typingEl.remove(); this._typingEl = null; }
        }

        // ── Mesaj Gönder ──
        async _sendMessage() {
            const query = this._chatInput.value.trim();
            if (!query) return;

            if (query.length > this._MAX_CHARS) {
                this._appendMessage('system', `⚠️ Sorunuz çok uzun (${query.length} karakter). Lütfen ${this._MAX_CHARS} karakterden kısa yazın.`);
                return;
            }

            this._appendMessage('user', query);
            this._chatInput.value = '';
            this._charCountEl.textContent = '0';
            this._chatHistory.push({ role: 'user', content: query });
            this._showTyping();

            try {
                const response = await fetch(`${this._config.apiUrl}/chat`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        query: query,
                        chat_history: this._chatHistory,
                        session_id: this._sessionId,
                        bot_type: this._config.botType
                    })
                });

                if (response.status === 429) {
                    this._hideTyping();
                    this._appendMessage('system', '⏳ Çok fazla soru gönderdiniz. Lütfen 1 dakika bekleyip tekrar deneyin.');
                    return;
                }

                if (!response.ok) throw new Error('Sunucu hatası: ' + response.status);

                const data = await response.json();
                this._hideTyping();
                this._appendMessage('bot', data.answer);
                this._chatHistory.push({ role: 'assistant', content: data.answer });

            } catch (error) {
                this._hideTyping();
                this._appendMessage('system', '❌ Hata: ' + error.message);
            }
        }

        // ── PDF Yönetim Modali ──
        async _openPdfManager() {
            this._pdfOverlay.classList.remove('rcw-hidden');
            await this._renderPdfList();
        }

        _closePdfManager() {
            this._pdfOverlay.classList.add('rcw-hidden');
        }

        async _renderPdfList() {
            // Yükleniyor spinner göster
            this._pdfList.innerHTML = `
                <div class="rcw-pdf-loading">
                    <div class="rcw-pdf-loading-spinner"></div>
                    Belgeler yükleniyor...
                </div>`;
            this._pdfCountBadge.textContent = '⏳';

            try {
                const resp = await fetch(`${this._config.apiUrl}/documents`);
                const data = await resp.json();
                const docs = data.documents || [];

                this._pdfCountBadge.textContent = `${docs.length} belge`;
                this._pdfList.innerHTML = '';

                if (docs.length === 0) {
                    this._pdfList.innerHTML = `
                        <div class="rcw-pdf-empty">
                            <div style="font-size:32px;margin-bottom:8px;">📂</div>
                            Henüz yüklenmiş belge bulunmuyor.
                        </div>`;
                    return;
                }

                docs.forEach(doc => {
                    const item = document.createElement('div');
                    item.className = 'rcw-pdf-item';
                    item.innerHTML = `
                        <div class="rcw-pdf-item-emoji">${doc.emoji}</div>
                        <div class="rcw-pdf-item-info">
                            <div class="rcw-pdf-item-label">${this._escapeHtml(doc.category_label)}</div>
                            <div class="rcw-pdf-item-filename" title="${this._escapeHtml(doc.filename)}">${this._escapeHtml(doc.filename)}</div>
                        </div>
                        <button class="rcw-pdf-delete-btn" data-filename="${this._escapeHtml(doc.filename)}" title="Sil" aria-label="Belgeyi sil">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    `;
                    // Silme butonuna event ekle
                    const delBtn = item.querySelector('.rcw-pdf-delete-btn');
                    delBtn.addEventListener('click', () => this._deletePdf(doc.filename, delBtn));
                    this._pdfList.appendChild(item);
                });

            } catch (err) {
                this._pdfList.innerHTML = `
                    <div class="rcw-pdf-empty">
                        ❌ Belgeler yüklenemedi.<br>
                        <small style="color:#ccc">${this._escapeHtml(err.message)}</small>
                    </div>`;
            }
        }

        // ── PDF Silme ──
        async _deletePdf(filename, btn) {
            if (!confirm(`"${filename}" belgesini silmek istediğinizden emin misiniz?\nBu işlem geri alınamaz.`)) return;

            // Butonu devre dışı bırak
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

            try {
                const resp = await fetch(`${this._config.apiUrl}/documents/${encodeURIComponent(filename)}`, {
                    method: 'DELETE'
                });
                const data = await resp.json();

                if (resp.ok) {
                    // Listeyi yenile
                    await this._renderPdfList();
                } else {
                    throw new Error(data.detail || 'Silme işlemi başarısız.');
                }
            } catch (err) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
                alert('❌ Silme hatası: ' + err.message);
            }
        }

        // ── PDF Yükleme ──
        async _handlePdfUpload(e) {
            const file = e.target.files[0];
            if (!file) return;

            // Yükleme başlamadan önce modaldaki butonu devre dışı bırak
            this._pdfUploadTrigger.disabled = true;
            this._pdfUploadTrigger.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...';

            const formData = new FormData();
            formData.append('file', file);

            try {
                const response = await fetch(`${this._config.apiUrl}/upload`, {
                    method: 'POST',
                    body: formData
                });
                const data = await response.json();

                if (response.ok) {
                    // Modali güncelle: listeyi yenile
                    await this._renderPdfList();
                    // Başarı mesajını modalın altına kısa süre göster, sonra chat'e yönlendir
                    this._closePdfManager();
                    this._showChatScreen();
                    this._appendMessage('system', `✅ ${data.message}`);
                } else {
                    throw new Error(data.detail || 'Yükleme başarısız.');
                }
            } catch (error) {
                this._closePdfManager();
                this._showChatScreen();
                this._appendMessage('system', `❌ Hata: ${error.message}`);
            } finally {
                this._fileInput.value = '';
                this._pdfUploadTrigger.disabled = false;
                this._pdfUploadTrigger.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Yeni PDF Yükle';
            }
        }

        // ── Ayarlar & FAQ CRUD ──
        _resetAddForm() {
            this._editingFaqId = null;
            this._newQuestionInput.value = '';
            this._newAnswerInput.value = '';
            this._newQuestionInput.style.borderColor = '';
            this._newAnswerInput.style.borderColor = '';
            this._addFaqBtn.innerHTML = '<i class="fa-solid fa-plus"></i> Ekle';
        }

        _renderSettingsList() {
            this._settingsFaqList.innerHTML = '';
            this._faqCountBadge.textContent = `${this._faqData.length} soru`;

            if (this._faqData.length === 0) {
                this._settingsFaqList.innerHTML = '<p class="rcw-settings-empty-state">Henüz soru eklenmedi.</p>';
                return;
            }

            this._faqData.forEach((item) => {
                const row = document.createElement('div');
                row.className = 'rcw-settings-faq-item';
                row.innerHTML = `
                    <div class="rcw-settings-faq-item-text">${this._escapeHtml(item.soru)}</div>
                    <div class="rcw-settings-faq-actions">
                        <button class="rcw-settings-faq-edit-btn" data-id="${item.id}" title="Düzenle"><i class="fa-solid fa-pen"></i></button>
                        <button class="rcw-settings-faq-delete-btn" data-id="${item.id}" title="Sil"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                `;
                this._settingsFaqList.appendChild(row);
            });

            this._settingsFaqList.querySelectorAll('.rcw-settings-faq-edit-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const item = this._faqData.find(f => f.id === btn.dataset.id);
                    if (item) {
                        this._newQuestionInput.value = item.soru;
                        this._newAnswerInput.value = item.cevap;
                        this._editingFaqId = item.id;
                        this._addFaqBtn.innerHTML = '<i class="fa-solid fa-check"></i> Güncelle';
                        this._newQuestionInput.focus();
                    }
                });
            });

            this._settingsFaqList.querySelectorAll('.rcw-settings-faq-delete-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._faqData = this._faqData.filter(f => f.id !== btn.dataset.id);
                    this._saveFaq(this._faqData);
                    this._renderSettingsList();
                    this._renderFaqList();
                    if (this._editingFaqId === btn.dataset.id) this._resetAddForm();
                });
            });
        }

        _handleAddFaq() {
            const soru = this._newQuestionInput.value.trim();
            const cevap = this._newAnswerInput.value.trim();

            if (!soru || !cevap) {
                this._newQuestionInput.style.borderColor = soru ? '' : '#e74c3c';
                this._newAnswerInput.style.borderColor = cevap ? '' : '#e74c3c';
                return;
            }

            this._newQuestionInput.style.borderColor = '';
            this._newAnswerInput.style.borderColor = '';

            if (this._editingFaqId) {
                const idx = this._faqData.findIndex(f => f.id === this._editingFaqId);
                if (idx !== -1) { this._faqData[idx].soru = soru; this._faqData[idx].cevap = cevap; }
            } else {
                this._faqData.push({ id: 'faq-' + Date.now(), soru, cevap });
            }

            this._saveFaq(this._faqData);
            this._renderSettingsList();
            this._renderFaqList();
            this._resetAddForm();
            this._newQuestionInput.focus();
        }

        // ── FAQ localStorage ──
        _loadFaq() {
            const key = `rcw_faq_${this._config.botType}`;
            try {
                const stored = localStorage.getItem(key);
                if (stored) return JSON.parse(stored);
            } catch (e) {}
            return [...this._DEFAULT_FAQ];
        }

        _saveFaq(data) {
            const key = `rcw_faq_${this._config.botType}`;
            try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) {}
        }

        // ── Yardımcılar ──
        _generateSessionId() {
            return (typeof crypto !== 'undefined' && crypto.randomUUID)
                ? crypto.randomUUID()
                : 'session-' + Date.now() + '-' + Math.random().toString(36).slice(2);
        }

        _escapeHtml(str) {
            return str
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }
    }

    // ═══════════════════════════════════════════════════════════
    // GLOBAL API — window.initRagChatbot()
    // ═══════════════════════════════════════════════════════════

    // Custom Element'i kaydet (zaten kayıtlı değilse)
    if (!customElements.get('rag-chatbot-widget')) {
        customElements.define('rag-chatbot-widget', RagChatbotWidget);
    }

    /**
     * RAG Chatbot Widget'ı başlatır ve sayfaya ekler.
     *
     * @param {Object} config
     * @param {string} config.apiUrl   - Backend API URL (örn: 'http://localhost:8000')
     * @param {string} [config.botType] - Bot türü, FAQ verileri için anahtar (örn: 'erasmus')
     *
     * @example
     * window.initRagChatbot({ apiUrl: 'http://localhost:8000', botType: 'erasmus' });
     */
    window.initRagChatbot = function (config) {
        config = config || {};

        // marked.js yüklü değilse CDN'den yükle, sonra widget'ı başlat
        if (!window.marked) {
            const markedScript = document.createElement('script');
            markedScript.src = 'https://cdn.jsdelivr.net/npm/marked/marked.min.js';
            markedScript.onload = () => _mountWidget(config);
            document.head.appendChild(markedScript);
        } else {
            _mountWidget(config);
        }
    };

    function _mountWidget(config) {
        // Zaten eklenmiş mi kontrol et
        if (document.querySelector('rag-chatbot-widget')) {
            console.warn('[RagChatbotWidget] Widget zaten sayfada mevcut.');
            return;
        }

        const widget = document.createElement('rag-chatbot-widget');
        widget.setConfig(config);
        document.body.appendChild(widget);
    }

})();
