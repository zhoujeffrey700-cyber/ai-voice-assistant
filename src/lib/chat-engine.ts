/* eslint-disable @typescript-eslint/no-explicit-any */
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import OpenAI from "openai";
import { google } from "googleapis";

const execFileAsync = promisify(execFile);
const BROWSER_PROFILE_DIR = path.join(process.cwd(), ".browser-agent-profile");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Tool definitions for Responses API format
const tools: OpenAI.Responses.Tool[] = [
  { type: "web_search_preview" },
  {
    type: "function",
    name: "create_calendar_event",
    description:
      "Schedule an event on the user's Google Calendar. Use ISO 8601 format for dates/times.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string", description: "Event title" },
          description: {
            type: "string",
            description: "Event description, or empty string if not provided",
          },
          start: {
            type: "string",
            description:
              "Start date/time in ISO 8601 format (e.g. 2026-02-05T10:00:00-08:00)",
          },
          end: {
            type: "string",
            description:
              "End date/time in ISO 8601 format (e.g. 2026-02-05T11:00:00-08:00)",
          },
          location: {
            type: "string",
            description: "Event location, or empty string if not provided",
          },
        },
        required: ["summary", "description", "start", "end", "location"],
        additionalProperties: false,
      },
    strict: true,
  },
  {
    type: "function",
    name: "draft_email",
    description: "Create a draft email in the user's Gmail account.",
    parameters: {
      type: "object",
      properties: {
        to: {
          type: "string",
          description: "Recipient email address",
        },
        subject: { type: "string", description: "Email subject line" },
        body: {
          type: "string",
          description: "Email body content (plain text)",
        },
      },
      required: ["to", "subject", "body"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "create_google_doc",
    description:
      "Create a new Google Doc with a title and optional content.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Document title" },
        content: {
          type: "string",
          description: "Text content to insert into the document",
        },
      },
      required: ["title", "content"],
      additionalProperties: false,
    },
    strict: true,
  },
    {
      type: "function",
      name: "browse_web",
      description:
        "Control a real browser to perform complex web tasks like filling forms, navigating multi-page workflows, extracting structured data, clicking buttons, or interacting with web apps. A visible Chromium window will open and you can watch it work. Use this for tasks that require actual browser interaction beyond just opening a URL.",
      parameters: {
        type: "object",
        properties: {
          task: {
            type: "string",
            description:
              "Detailed description of what to do in the browser (e.g. 'Go to amazon.com, search for wireless headphones, and return the top 3 results with prices')",
          },
        },
        required: ["task"],
        additionalProperties: false,
      },
      strict: true,
    },
    {
      type: "function",
      name: "open_login_browser",
      description:
        "Open a persistent browser window so the user can manually log into a website. The browser stays open for 2 minutes. Use when the user wants to sign into a site for future automated browsing.",
      parameters: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "The URL to open for login (e.g. https://accounts.google.com)",
          },
        },
        required: ["url"],
        additionalProperties: false,
      },
      strict: true,
    },
];

async function createCalendarEvent(
  accessToken: string,
  args: {
    summary: string;
    description?: string;
    start: string;
    end: string;
    location?: string;
  }
) {
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });

  const calendar = google.calendar({ version: "v3", auth: oauth2Client });

  const event = await calendar.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: args.summary,
      description: args.description,
      location: args.location,
      start: { dateTime: args.start },
      end: { dateTime: args.end },
    },
  });

  return {
    success: true,
    eventId: event.data.id,
    link: event.data.htmlLink,
    summary: event.data.summary,
  };
}

async function draftEmail(
  accessToken: string,
  args: { to: string; subject: string; body: string }
) {
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });

  const gmail = google.gmail({ version: "v1", auth: oauth2Client });

  const message = [
    `To: ${args.to}`,
    `Subject: ${args.subject}`,
    "",
    args.body,
  ].join("\n");

  const encodedMessage = Buffer.from(message)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const draft = await gmail.users.drafts.create({
    userId: "me",
    requestBody: { message: { raw: encodedMessage } },
  });

  return {
    success: true,
    draftId: draft.data.id,
    to: args.to,
    subject: args.subject,
  };
}

async function createGoogleDoc(
  accessToken: string,
  args: { title: string; content?: string }
) {
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });

  const docs = google.docs({ version: "v1", auth: oauth2Client });

  const doc = await docs.documents.create({
    requestBody: { title: args.title },
  });

  if (args.content && doc.data.documentId) {
    await docs.documents.batchUpdate({
      documentId: doc.data.documentId,
      requestBody: {
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: args.content,
            },
          },
        ],
      },
    });
  }

  return {
    success: true,
    documentId: doc.data.documentId,
    title: doc.data.title,
    link: `https://docs.google.com/document/d/${doc.data.documentId}/edit`,
  };
}

// --- Browser agent using agent-browser CLI + OpenAI Responses API ---

const AB_BASE_ARGS = ["--profile", BROWSER_PROFILE_DIR, "--headed", "--args", "--no-sandbox,--disable-blink-features=AutomationControlled"];

function shellQuote(s: string): string {
  return `'${s.replace(/'/g, "'\\''")}'`;
}

async function ab(args: string[], timeoutMs = 30_000): Promise<string> {
  const allArgs = ["agent-browser", ...AB_BASE_ARGS, ...args];
  const cmd = ["npx", ...allArgs.map(shellQuote)].join(" ");
  const { promisify } = await import("util");
  const { exec } = await import("child_process");
  const execAsync = promisify(exec);
  const { stdout, stderr } = await execAsync(cmd, {
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
    env: {
      ...process.env,
      AGENT_BROWSER_PROFILE: BROWSER_PROFILE_DIR,
      PATH: process.env.PATH || "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin",
    },
  });
  return (stdout + stderr).trim();
}

const BROWSER_TOOLS: OpenAI.Responses.Tool[] = [
  {
    type: "function",
    name: "ab_open",
    description: "Navigate the browser to a URL",
    parameters: {
      type: "object",
      properties: { url: { type: "string" } },
      required: ["url"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "ab_snapshot",
    description: "Get a snapshot of the current page's interactive elements with refs (e.g. @e1, @e2). Use this to see what's on the page and find elements to interact with.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "ab_click",
    description: "Click an element by its ref (e.g. @e1) from the snapshot",
    parameters: {
      type: "object",
      properties: { ref: { type: "string", description: "Element ref like @e1" } },
      required: ["ref"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "ab_fill",
    description: "Clear and fill an input element by its ref with the given text",
    parameters: {
      type: "object",
      properties: {
        ref: { type: "string", description: "Element ref like @e1" },
        text: { type: "string" },
      },
      required: ["ref", "text"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "ab_press",
    description: "Press a keyboard key (e.g. Enter, Tab, Escape)",
    parameters: {
      type: "object",
      properties: { key: { type: "string" } },
      required: ["key"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "ab_scroll",
    description: "Scroll the page in a direction (up, down, left, right)",
    parameters: {
      type: "object",
      properties: { direction: { type: "string", description: "up, down, left, or right" } },
      required: ["direction"],
      additionalProperties: false,
    },
    strict: true,
  },
    {
      type: "function",
      name: "ab_get_text",
      description: "Get the visible text content of the entire page",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
      strict: true,
    },
    {
      type: "function",
      name: "ab_get_element_text",
      description: "Get the visible text content of a specific element by ref",
      parameters: {
        type: "object",
        properties: { ref: { type: "string", description: "Element ref like @e1" } },
        required: ["ref"],
        additionalProperties: false,
      },
      strict: true,
    },
  {
    type: "function",
    name: "ab_screenshot",
    description: "Take a screenshot of the current page to see its visual state",
    parameters: {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    type: "function",
    name: "done",
    description: "Task is complete. Return the final answer/result.",
    parameters: {
      type: "object",
      properties: { result: { type: "string" } },
      required: ["result"],
      additionalProperties: false,
    },
    strict: true,
  },
];

async function browseWeb(task: string) {
  try {
    const input: any[] = [
      {
        role: "system",
        content: `You control a browser via the agent-browser CLI to complete tasks. You interact with the page using snapshot refs (@e1, @e2, etc.).

Workflow:
1. Use "ab_open" to navigate to a URL
2. Use "ab_snapshot" to see interactive elements with refs
3. Use "ab_click", "ab_fill", "ab_press" to interact using those refs
4. Use "ab_snapshot" again after actions to see the updated page
5. Use "ab_get_text" to extract the full page text, or "ab_get_element_text" for a specific element
6. Use "ab_screenshot" if you need to see the visual layout
7. Call "done" with the result when finished

Tips:
- To email an image generated in Gemini: you may need to scroll down to see the image and the options below it. Click the 3 vertical dots (⋮) below the image in the chat, then click "Draft in Gmail". This is the fastest way.

Rules:
- Always take a snapshot after navigating or performing actions
- Use the @ref IDs from the snapshot (e.g. @e1, @e3) — never use CSS selectors
- Be efficient — don't take unnecessary steps`,
      },
      { role: "user", content: `Task: ${task}` },
    ];

    for (let step = 0; step < 20; step++) {
      const response = await openai.responses.create({
          model: "gpt-5.2",
          tools: BROWSER_TOOLS,
          tool_choice: "required",
          input,
        });


      const functionCalls = response.output.filter(
        (item: any) => item.type === "function_call"
      );

      if (functionCalls.length === 0) break;

      for (const fc of functionCalls) {
        const args = JSON.parse(fc.arguments);
        let toolResult = "";

        try {
          switch (fc.name) {
            case "ab_open":
              toolResult = await ab(["open", args.url]);
              break;
            case "ab_snapshot":
              toolResult = await ab(["snapshot", "-i", "-c"]);
              break;
            case "ab_click":
              toolResult = await ab(["click", args.ref]);
              break;
            case "ab_fill":
              toolResult = await ab(["fill", args.ref, args.text]);
              break;
            case "ab_press":
              toolResult = await ab(["press", args.key]);
              break;
            case "ab_scroll":
              toolResult = await ab(["scroll", args.direction]);
              break;
            case "ab_get_text": {
                toolResult = await ab(["get", "text"]);
                if (toolResult.length > 8000) toolResult = toolResult.slice(0, 8000) + "\n... (truncated)";
                break;
              }
              case "ab_get_element_text": {
                toolResult = await ab(["get", "text", args.ref]);
                if (toolResult.length > 8000) toolResult = toolResult.slice(0, 8000) + "\n... (truncated)";
                break;
              }
            case "ab_screenshot": {
              const screenshotPath = path.join(process.cwd(), ".browser-agent-screenshot.png");
              await ab(["screenshot", screenshotPath]);
              const fs = await import("fs");
              const buf = fs.readFileSync(screenshotPath);
              const b64 = buf.toString("base64");
              // Push the function_call and its image result
              input.push(fc);
              input.push({
                type: "function_call_output",
                call_id: fc.call_id,
                output: "[Screenshot taken]",
              });
              input.push({
                role: "user",
                content: [
                  {
                    type: "input_image",
                    image_url: `data:image/png;base64,${b64}`,
                  },
                ],
              });
              continue;
            }
              case "done":
                return { success: true, task, result: args.result };
          }
        } catch (err: any) {
          toolResult = `Error: ${err.message}`;
        }

        input.push(fc);
        input.push({
          type: "function_call_output",
          call_id: fc.call_id,
          output: toolResult || "(no output)",
        });
      }
    }

    // Max steps reached — get final page text
    const finalText = await ab(["get", "text"]).catch(() => "");
    return {
      success: true,
      task,
      result: finalText || "Task completed (max steps reached).",
    };
  } catch (err: any) {
    return { success: false, task, error: err.message || "Browser task failed" };
  }
}

async function openLoginBrowser(url: string) {
  // Open a headed browser with persistent profile so the user can log in manually.
  // The session cookies persist in BROWSER_PROFILE_DIR for future browseWeb() calls.
  try {
    // Close any existing session first so we get a fresh headed window
    await ab(["close"], 10_000).catch(() => {});

    // Navigate to the login URL — this starts a new headed daemon
    await ab(["open", url], 30_000);

    // Browser stays open via the daemon — user has 2 min to log in, then we close
    await new Promise((resolve) => setTimeout(resolve, 120_000));
    await ab(["close"], 10_000).catch(() => {});

    return { success: true, message: `Browser session for ${url} completed. Login cookies saved for future use.` };
  } catch (err: any) {
    // If the user closed the browser early, that's fine
    if (err.killed || err.signal === "SIGTERM") {
      return { success: true, message: `Browser session for ${url} completed. Login cookies saved for future use.` };
    }
    return { success: false, message: `Failed to open login browser: ${err.message}` };
  }
}

// --- Main chat processing ---

export interface ToolResult {
  action: string;
  result: any;
}

export interface ChatResult {
  message: string;
  toolResults: ToolResult[];
}

/**
 * Process a chat message through OpenAI Responses API with tool support.
 * Used by both the native chat API and the SMS handler.
 */
export async function processChat(
  messages: Array<{ role: string; content: string }>,
  accessToken: string | null,
  userEmail?: string | null
): Promise<ChatResult> {
  const today = new Date();
  const systemMessage = {
    role: "system" as const,
    content: `You are a helpful AI voice assistant. Today's date is ${today.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })} and the current time is ${today.toLocaleTimeString("en-US")}. The user's timezone is ${Intl.DateTimeFormat().resolvedOptions().timeZone}.

You can help the user with:
1. Scheduling events on Google Calendar
2. Drafting emails in Gmail  
3. Creating Google Docs
4. Searching the web for current information, news, weather, prices, or anything requiring up-to-date data (built-in web search)
5. Browsing the web with a real browser - filling forms, clicking buttons, navigating websites, extracting data, and performing complex multi-step web tasks
6. Opening a login browser session - when the user needs to sign into a website first, open a persistent browser for them to log in manually (stays open 2 minutes)

When the user asks you to do something, use the appropriate tool. Be conversational and confirm what you've done.
When scheduling events, if the user doesn't specify a time zone, use the current timezone. If they don't specify a year, assume the current year. If they say "tomorrow", calculate the correct date. For event end times, if not specified, default to 1 hour after the start time.
When the user asks a question about current events, facts, or anything you're unsure about, use web search to find up-to-date information. Summarize the search results concisely.
IMPORTANT: When the user says "go to [website]" and wants to perform actions there (search, click, fill forms, interact), ALWAYS use the browse_web tool. Do NOT refuse or say you can't access websites. The browse_web tool opens a real browser and can interact with ANY website including ChatGPT, Google, Amazon, etc.
When the user refers to "my email", they mean their Gmail account${userEmail ? ` (${userEmail})` : ""} that they are signed in with.
When the user says to do something "using Gemini" or mentions Gemini, they mean to use the browse_web tool to go to gemini.google.com and perform the task there.
Keep responses concise since they will be read aloud.`,
  };

  const input: any[] = [systemMessage, ...messages];

  const toolResults: ToolResult[] = [];
  let currentInput: any[] = [...input];
  const MAX_ROUNDS = 10;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const response = await openai.responses.create({
      model: "gpt-5.2",
      tools,
      tool_choice: "auto",
      input: currentInput,
    });

    // Check if there are function_call items in the output
    const functionCalls = response.output.filter(
      (item: any) => item.type === "function_call"
    );

    if (functionCalls.length === 0) {
      // No tool calls — return the text output directly
      return {
        message: response.output_text,
        toolResults,
      };
    }

    // Append the model's output (including function_call items) to the conversation
    currentInput = [...currentInput, ...response.output];

    // Process each function call and append results
    for (const fc of functionCalls) {
      const args = JSON.parse(fc.arguments);
      let result: any;

      try {
        switch (fc.name) {
          case "create_calendar_event":
            if (!accessToken) throw new Error("Google account not connected");
            result = await createCalendarEvent(accessToken, args);
            toolResults.push({ action: "calendar_event", result });
            break;
          case "draft_email":
            if (!accessToken) throw new Error("Google account not connected");
            result = await draftEmail(accessToken, args);
            toolResults.push({ action: "email_draft", result });
            break;
          case "create_google_doc":
            if (!accessToken) throw new Error("Google account not connected");
            result = await createGoogleDoc(accessToken, args);
            toolResults.push({ action: "google_doc", result });
            break;
              case "browse_web":
              result = await browseWeb(args.task);
              toolResults.push({ action: "browse_web", result });
              break;
            case "open_login_browser":
              result = await openLoginBrowser(args.url);
              toolResults.push({ action: "open_login_browser", result });
              break;
            default:
            result = { error: "Unknown function" };
        }
      } catch (err: any) {
        result = { error: err.message || "Tool execution failed" };
        toolResults.push({ action: fc.name, result });
      }

      currentInput.push({
        type: "function_call_output",
        call_id: fc.call_id,
        output: JSON.stringify(result),
      });
    }
  }

  // If we exhausted MAX_ROUNDS, do one final call without tool_choice to get a text response
  const finalResponse = await openai.responses.create({
    model: "gpt-5.2",
    input: currentInput,
  });

  return {
    message: finalResponse.output_text,
    toolResults,
  };
}
