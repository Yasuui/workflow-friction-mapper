# Privacy statement

Workflow Friction Mapper is a chat agent that reads the workflow you share in order to optimize it. There is no account and no workflow database.

## Data flow

1. You paste a process, tap a starter, or attach a file in the chat.
2. That message and the attached files are posted to /api/optimize. PDFs and text files are read in server memory for that request and are not saved. The server sends the text it read back to your browser, so quotes can be checked.
3. Demo mode (no configured provider): a local streamed brief is generated on the server from what you shared. It does not call a model provider.
4. Live mode sends the relevant conversation, up to 12,000 characters of text from each document, and attached images to the configured model provider. Each request writes one server log line with the outcome, model, number of generations and duration, and no message content. Hosted requests first use Vercel Firewall for per-client IP and shared request limits. With hosted Gemini enabled, Google receives the request. In Gateway mode, Vercel AI Gateway also processes the conversation and attachments en route to Google. An invalid plan may trigger one more request with the same inputs. A rules-based fallback after that check does not undo transmission.
   In the optional Gemini trial, Google processes these messages. Free-tier data may be used to improve Google products. Use fictional examples only. See [Google’s pricing and data-use table](https://ai.google.dev/gemini-api/docs/pricing).
5. Copy and download (Markdown/PDF) run in the browser.
6. Refreshing or starting a new chat clears the thread from memory.
7. A small set of cookieless, anonymous product events is defined for PostHog. The current release does not deliver them, because its own filter removes a field PostHog requires.

## Sharing and referrals

Checklist edits stay in this open brief. The booking and referral links point to Cal.com with fixed campaign tags only. Copying a referral link does not send a message. Opening it takes you to Cal.com, where you choose whether to share your contact details. Optional analytics count booking clicks and referral copies, not completed bookings. Setup guides open external sites without workflow details.

## Anonymous product analytics

PostHog is configured in cookieless mode. It does not use browser cookies, local storage, or session storage, and it does not create named user profiles. Session replay is disabled. Autocapture, automatic pageview capture, and automatic exception capture are also disabled.

Only explicit product events are recorded (view, starter selected, analysis completed as score bands, copy/download, structured feedback, outbound links). Workflow text is never sent to PostHog.

## What is never collected for analytics

No names or email addresses are collected. The analytics payload excludes workflow descriptions, steps, report text, exact minutes, frequency, names, free-text feedback, and session replay.

The public host and, in live mode, the model provider process the chat content required to answer you. PostHog does not receive that content.

## Official documentation

In live mode the server can request up to two public help articles from the approved catalog. Publishers receive ordinary server requests for fixed URLs. The app does not attach the conversation, files, identifiers or model credentials. The requested page can indicate the general topic. Public article text is cached in server memory for up to an hour. Short excerpts are sent with the request to the model. Opening a source link visits the publisher directly in your browser.

## Responsible use

Do not enter secrets, passwords, or personal identifiers you would not send to a writing assistant. Use synthetic examples when evaluating sensitive workflows.
