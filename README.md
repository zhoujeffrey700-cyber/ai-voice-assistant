# AI Assistant

A full-stack Next.js AI assistant capable of reasoning, searching the web (via `agent-browser`), and interacting via SMS (via Twilio). 

## Features
- **Web Browsing**: The assistant can browse websites and interact with elements using `agent-browser`.
- **SMS Integration**: Send and receive SMS through Twilio.
- **Voice Capabilities**: Integrate ElevenLabs for high-quality TTS.
- **Google Authentication**: Secured with NextAuth Google provider.
- **Modern UI**: Built with Tailwind CSS and Framer Motion.

## Prerequisites

You will need accounts and API keys for the following services:
- [Google Cloud Console](https://console.cloud.google.com/) (For Google OAuth credentials)
- [OpenAI](https://platform.openai.com/) (For AI reasoning and chat completion)
- [ElevenLabs](https://elevenlabs.io/) (For text-to-speech)
- [Twilio](https://www.twilio.com/) (For SMS functionality)
- [ngrok](https://ngrok.com/) (Or another tunneling service to receive Twilio webhooks locally)

## Getting Started

1. **Clone the repository**

2. **Install dependencies**
   ```bash
   bun install
   # or
   npm install
   ```

3. **Set up environment variables**
   Copy the example environment file:
   ```bash
   cp .env.example .env.local
   ```
   Open `.env.local` and fill in all the required variables:
   - `AUTH_SECRET`: Generate one using `npx auth secret`
   - `AUTH_GOOGLE_ID` & `AUTH_GOOGLE_SECRET`: From your Google Cloud Console
   - `OPENAI_API_KEY`: From OpenAI
   - `ELEVENLABS_API_KEY`: From ElevenLabs
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`: From Twilio Console
   - `NEXT_PUBLIC_APP_URL`: Your public ngrok URL (e.g., `https://your-ngrok-id.ngrok-free.app`)

4. **Run the development server**
   ```bash
   bun run dev
   # or
   npm run dev
   ```

5. **Twilio Webhook Setup (Optional, for SMS)**
   If you want to use the SMS functionality locally:
   - Run ngrok: `ngrok http 3000`
   - Copy the HTTPS URL and set it as `NEXT_PUBLIC_APP_URL` in `.env.local`.
   - In your Twilio console, configure your phone number's "A MESSAGE COMES IN" webhook to: `${NEXT_PUBLIC_APP_URL}/api/sms`

## Architecture overview
- **Frontend**: Next.js App Router, Tailwind CSS, Lucide Icons, Framer Motion.
- **Authentication**: NextAuth.js (v5 beta) using Google Provider.
- **AI Engine**: OpenAI Node SDK combined with custom tool calling for `agent-browser`.
- **SMS**: Twilio Node SDK, Next.js API Routes for webhook ingestion.

## License
MIT
