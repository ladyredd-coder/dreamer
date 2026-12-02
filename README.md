# 🌙 Somnia — Multi-Modal Dream Journal

> **Capture the dream before waking dissolves it.**  
> Voice-record, transcribe, visualize, and analyze your dreams through Jungian psychology and real-time AI dialogue.

![TypeScript](https://img.shields.io/badge/TypeScript-98%25-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Gemini API](https://img.shields.io/badge/Google_Gemini-Multi--Modal_AI-8E75B2?style=for-the-badge&logo=google&logoColor=white)

---

## 📖 Overview

**Somnia** is a local-first, multi-modal dream journal built to bridge the fleeting moment between waking and forgetting. Speak freely into your microphone the second you wake up—Somnia transcribes your narrative, paints a surrealist interpretation of your dream's core emotional theme, maps recognized **Jungian archetypes**, and opens both a text chat and **real-time live voice conversation** to unpack recurring symbols.

---

## ✨ Key Features

- 🎙️ **Morning Capture Studio:** Four flexible ways to log dreams upon waking—live microphone recording with a real-time waveform visualizer and timer, audio file upload, written entry, or real-time Live Voice conversation.
- ✍️ **AI Audio Transcription:** Converts raw morning voice recordings and uploaded audio memos into clean, editable prose.
- 🎨 **Surrealist Emotional Artwork:** Generates custom surrealist paintings reflecting the core emotional theme of each dream, complete with **1K, 2K, and 4K** resolution controls for initial generation or monograph regeneration.
- 🧠 **Structured Jungian Monograph:** Produces a psychological breakdown beneath each artwork covering the core emotional theme, recognized Jungian archetypes, a symbolic lexicon, psychological synthesis, and personal reflection prompts.
- 🏷️ **8-Mood Emotional Tagging:** Multi-select mood icons (**Anxious, Ethereal, Joyful, Surreal, Melancholic, Lucid, Nostalgic, Uncanny**) stored on each entry, passed as psychological context to the AI, and filterable in the archive.
- 💬 **Multi-Turn Symbol Dialogue:** Streaming Jungian Dream Analyst chat pre-loaded with your dream's full context, mood tags, and one-click clickable symbols.
- 🗣️ **Real-Time Live Voice Conversations:** Low-latency bidirectional WebSocket voice bridge (16kHz PCM mic input / 24kHz gapless PCM audio output) with interruption support and live transcription—available both at waking capture and inside saved dream monographs.
- 📚 **Dream Archive & Archetype Index:** Client-side persistence powered by **IndexedDB** with full-text/mood search and an Archetype Index tracking recurring psychological patterns over time.
- 🌓 **Adaptive Light & Dark Modes:** Persistent theme toggle built with Tailwind CSS v4 `@custom-variant dark` and custom typography (**Google Sans Flex** for headings + **Inter** for body copy).

---

## 🤖 AI Models & API Architecture

| Feature | Endpoint | Model Used | Purpose & Notes |
| :--- | :--- | :--- | :--- |
| **Audio Transcription** | `/api/dreams/transcribe` | `gemini-3.5-transcribe` | Transcribes recorded or uploaded voice memos into prose |
| **Surrealist Artwork** | `/api/dreams/image` | `gemini-3-pro-image-preview` | Generates 1K / 2K / 4K surrealist dream imagery *(requires billing-enabled API key)* |
| **Jungian Interpretation** | `/api/dreams/interpret` | `gemini-4-hydrogen` *(fallback: `gemini-3.1-flash-lite`)* | Structured psychological monograph with `ThinkingLevel.LOW` & automatic 503 fallback |
| **Symbol Chat** | `/api/dreams/chat` | `gemini-4-hydrogen` | Streaming multi-turn Jungian symbol analysis |
| **Live Voice Bridge** | `/api/live` (WebSocket) | `gemini-3.8-live` | Real-time bidirectional voice sessions with live input/output transcription |

---

## 🎨 Design System & Color Palette

Somnia pairs **Google Sans Flex** (variable optical sizing for headers and display titles) with **Inter** (for body text, transcripts, and chat dialogue).

| Token Role | ☀️ Light Mode | 🌙 Dark Mode |
| :--- | :--- | :--- |
| **Canvas Background** | `#FFFAE8` (Warm Cream Ivory) | `#050911` / `#0A1424` (Nocturnal Navy-Black) |
| **Primary Typography** | `#000000` & `#003F7D` (Deep Navy) | `#FFFAE8` (Warm Ivory) |
| **Primary Actions & Waveforms** | `#0D79B9` / `#118BD4` (Cerulean) | `#29A9E2` / `#84CEEF` (Sky Blue) |
| **Secondary Highlights** | `#866AAF` (Muted Lavender) | `#866AAF` (Muted Lavender) |

---

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4
- **Backend:** Node.js, Express (`server.ts`), WebSockets (`ws`)
- **AI SDK:** `@google/genai` (Gemini Multi-Modal & Live API)
- **Storage:** Browser IndexedDB (local-first dream monograph persistence) & `localStorage` (theme preferences)

---

## 🚀 Getting Started Locally

### Prerequisites
- **Node.js** (v20+ recommended) or **Bun**
- A **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey) *(Note: `gemini-3-pro-image-preview` requires a billing-enabled key for image generation; text interpretation and chat work on standard keys)*

### 1. Clone the Repository
```bash
git clone [https://github.com/ladyredd-coder/dreamer.git](https://github.com/ladyredd-coder/dreamer.git)
cd dreamer
