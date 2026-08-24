# Chatbot Project

A chatbot application powered by Google AI Studio / Gemini models.

## Features
- Python backend for managing conversational AI models.
- Uses vector store and RAG (Retrieval-Augmented Generation) capabilities.
- Local SQLite database (`usage.db`) to track usage.

## Setup

1. Copy `.env.example` to `.env` and enter your API key:
   ```bash
   cp .env.example .env
   ```
2. Set your `GOOGLE_API_KEY` in the `.env` file.
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

## Note on `.env`
Your `.env` file contains sensitive information like API keys and must not be committed to version control. The `.gitignore` file is configured to exclude it.
