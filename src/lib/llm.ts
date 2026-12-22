import { loadStoryMessages, loadStoryContext, updateStoryContext } from './story-service';
import { updateLastResponseTime } from './llm-store';

interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface LLMResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: {
    index: number;
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }[];
}

// Never log prompts, bearer tokens, raw provider errors or completion text.
export class NarrationError extends Error {
  constructor(message: string, readonly retryAt = 0) {
    super(message);
  }
}

function retryDeadline(header: string | null) {
  if (!header) return Date.now() + 60000;
  const timestamp = /^\d+$/.test(header) ? Date.now() + Number(header) * 1000 : Date.parse(header);
  return Number.isFinite(timestamp) ? timestamp : Date.now() + 60000;
}

async function requestCompletion(payload: { model: string; messages: { role: string; content: string }[] }): Promise<LLMResponse> {
  const endpoint = import.meta.env.VITE_LLM_API_ENDPOINT;
  const start = Date.now();
  let status: number | undefined;
  function fail(reason: string, message: string, retryAt = 0): never {
    console.error('LLM request failed', { reason, status, model: payload.model, elapsedMs: Date.now() - start });
    throw new NarrationError(message, retryAt);
  }

  if (!endpoint || !payload.model) {
    fail('configuration', 'The narrator endpoint or model is missing.');
  }
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + import.meta.env.VITE_LLM_API_KEY
      },
      body: JSON.stringify(payload)
    });
    status = response.status;
    if (!response.ok) {
      const body = await response.text();
      if (/not available in your subscription tier/i.test(body)) {
        fail('model_access', 'The narrator model is unavailable on the current subscription tier. The site owner must select an available model.');
      }
      if (status === 429) {
        fail('rate_limit', 'The narrator reached a rate limit.',
          retryDeadline(response.headers.get('Retry-After')));
      }
      if (status === 401 || status === 403) fail('access_denied', 'The narrator service denied access. Check the model and API credentials.');
      fail('http', `The narrator service returned HTTP ${status}.`);
    }
    const data: LLMResponse = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      fail('empty_response', 'The narrator returned no text.');
    }
    return data;
  } catch (error) {
    if (error instanceof NarrationError) throw error;
    if (error instanceof SyntaxError) return fail('invalid_json', 'The narrator sent an unreadable response.');
    return fail('network', 'Could not reach the narrator service. Check connectivity and browser access.');
  }
}

// Message history management
let storyId: string = '';
let turnsSinceSummary = 0;
let coreStoryFacts: string = ''; // Tier 1: Core story facts
let recentMessageBuffer: LLMMessage[] = []; // Tier 2: Recent messages
let summarizedChunks: string[] = []; // Tier 3: Summarized older messages

export async function initializeMessageHistory(systemPrompt: string, inStoryId: string): Promise<void> {
  //console.log('Initializing message history with system prompt');

  storyId = inStoryId;
  turnsSinceSummary = 0;
  summarizedChunks = [];
  
  // Load story context from the database into coreStoryFacts
  coreStoryFacts = await loadStoryContext(storyId);

  // Load all narrator messages from the story into recentMessageBuffer
  const storyMessages = await loadStoryMessages(storyId);

  recentMessageBuffer = storyMessages
    .filter(msg => msg.type === 'narrator' &&
      msg.content !== 'An error occurred while generating the narration. Please try again later.')
    .map(msg => ({
      role: 'assistant' as const,
      content: msg.content
    }));

  // Add the system prompt to the beginning of the recentMessageBuffer
  recentMessageBuffer.unshift({ role: 'system', content: systemPrompt });

  console.log('Message history initialized with:', {
    coreStoryFacts: coreStoryFacts.length > 0 ? 'Loaded' : 'Empty',
    recentMessageBufferLength: recentMessageBuffer.length
  });


}

// Simple token estimation (characters / 4 is a common approximation)
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
async function extractKeyFacts(messages: LLMMessage[]): Promise<string> {
  if (messages.length === 0) return '';

  const prompt = `Review the following conversation history and extract the most crucial, enduring facts about the story, characters, and world. Focus on details that are essential for maintaining continuity and understanding the core narrative. Summarize these facts concisely.\n\nConversation:\n${messages.map(msg => `${msg.role}: ${msg.content}`).join('\n')}\n\nExtracted Core Facts:`;

  const requestPayload = {
    model: import.meta.env.VITE_LLM_MODEL_NAME,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: Number(import.meta.env.VITE_LLM_SUMMARY_TOKENS || 512),
    temperature: Number(import.meta.env.VITE_LLM_STORY_TEMPERATURE || 0.7),
  };

  try {
    const data = await requestCompletion(requestPayload);
    const content = data.choices[0].message.content;
    return content;
  } catch (error) {
    console.error('Error extracting key facts:', error);
    // Return empty string or handle error appropriately
    return '';
  }
}

async function compressMessageBuffer(messages: LLMMessage[]): Promise<LLMMessage[]> {
  if (messages.length === 0) return [];

  const prompt = `Summarize the following conversation messages into a concise narrative chunk that captures the key events and outcomes. This summary will be used to provide context to the AI for future interactions. Keep the summary brief and focused on plot progression and important character actions.\n\nMessages to Summarize:\n${messages.map(msg => `${msg.role}: ${msg.content}`).join('\n')}\n\nSummary:`;

  const requestPayload = {
    model: import.meta.env.VITE_LLM_MODEL_NAME,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: Number(import.meta.env.VITE_LLM_SUMMARY_TOKENS || 512),
    temperature: Number(import.meta.env.VITE_LLM_STORY_TEMPERATURE || 0.7),
  };

  try {
    const data = await requestCompletion(requestPayload);
    const content = data.choices[0].message.content;
    // Return the summary as a single message
    return [{ role: 'assistant', content: `Summary of previous events: ${content}` }];
  } catch (error) {
    console.error('Error compressing message buffer:', error);
    // Return empty array or handle error appropriately
    return [];
  }
}

async function getMessageHistory(): Promise<LLMMessage[]> {
  const messagesToSend: LLMMessage[] = [];
  // Allow some buffer to avoid exceeding the token limit exactly
  const maxTokens = Number(import.meta.env.VITE_LLM_MAX_TOKENS || 1024) * 0.9;
  let currentTokenCount = 0;

  // 1. Add System Prompt (always included)
  const systemMessage = recentMessageBuffer.find(msg => msg.role === 'system');
  if (systemMessage) {
    messagesToSend.push(systemMessage);
    currentTokenCount += estimateTokens(systemMessage.content);
  }

  // 2. Add Core Story Facts (if available)
  if (coreStoryFacts) {
    const coreFactsMessage: LLMMessage = { role: 'system', content: `Core Story Facts: ${coreStoryFacts}` };
    const coreFactsTokenCount = estimateTokens(coreFactsMessage.content);
    if (currentTokenCount + coreFactsTokenCount <= maxTokens) {
      messagesToSend.push(coreFactsMessage);
      currentTokenCount += coreFactsTokenCount;
    } else {
      console.warn('Not enough space for core story facts in context window.');
    }
  }

  // 3. Add Summarized Chunks (oldest first, as space allows)
  for (const chunk of summarizedChunks) {
    const chunkMessage: LLMMessage = { role: 'assistant', content: `Summary of previous events: ${chunk}` };
    const chunkTokenCount = estimateTokens(chunkMessage.content);
    if (currentTokenCount + chunkTokenCount <= maxTokens) {
      messagesToSend.push(chunkMessage);
      currentTokenCount += chunkTokenCount;
    } else {
      console.warn('Not enough space for all summarized chunks in context window.');
      break; // Stop adding chunks if limit is reached
    }
  }

  // 4. Add Recent Messages (most recent first, as space allows)
  const recentMessagesToAdd: LLMMessage[] = [];
  for (let i = recentMessageBuffer.length - 1; i >= 0; i--) {
    const message = recentMessageBuffer[i];
    if (message.role === 'system') continue; // System message already added

    const messageTokenCount = estimateTokens(message.content);
    if (currentTokenCount + messageTokenCount <= maxTokens) {
      recentMessagesToAdd.unshift(message); // Add to the beginning to maintain chronological order
      currentTokenCount += messageTokenCount;
    } else {
      console.warn('Not enough space for all recent messages in context window.');
      break; // Stop adding recent messages if limit is reached
    }
  }
  messagesToSend.push(...recentMessagesToAdd);


  console.log('Constructed message history for LLM:', {
    messageCount: messagesToSend.length,
    currentTokenCount: currentTokenCount
  });

  return messagesToSend;
}

async function rememberTurn(prompt: string, content: string) {
  recentMessageBuffer.push({ role: 'user', content: prompt }, { role: 'assistant', content });
  // Batch maintenance instead of spending up to four extra API calls per turn.
  if (++turnsSinceSummary < 5) return;
  turnsSinceSummary = 0;

  if (recentMessageBuffer.length > 20) {
    // Retain the system message and the most recent five turns.
    const older = recentMessageBuffer.slice(1, -10);
    const summary = await compressMessageBuffer(older);
    if (summary.length) {
      summarizedChunks = [...summarizedChunks, ...summary.map(item => item.content)].slice(-5);
      recentMessageBuffer.splice(1, older.length);
    }
    return;
  }

  const facts = await extractKeyFacts([
    ...summarizedChunks.map(chunk => ({ role: 'assistant' as const, content: chunk })),
    ...recentMessageBuffer.filter(msg => msg.role !== 'system')
  ]);
  if (facts && facts !== coreStoryFacts) {
    coreStoryFacts = facts;
    updateStoryContext(storyId, facts).catch(() => console.warn('Could not save story context'));
  }
}

export async function aiOptimize(input: string): Promise<string> {
  const prompt = `Expand and enhance this text to make it more engaging and descriptive, while keeping it under 500 characters:\n\n${input}`;

  const requestPayload = {
    model: import.meta.env.VITE_LLM_MODEL_NAME,
    messages: [
      { role: 'user', content: prompt }
    ],
    max_tokens: Number(import.meta.env.VITE_LLM_SUMMARY_TOKENS || 512),
    temperature: Number(import.meta.env.VITE_LLM_STORY_TEMPERATURE || 0.7),
  };

  try {
    const data = await requestCompletion(requestPayload);
    const content = data.choices[0].message.content;

    return content.slice(0, 500); // Ensure it's within limit
  } catch (error) {
    console.error('Error optimizing text:', error);
    throw error;
  }
}

async function generateImageFromText(text: string, style: string = 'anime style'): Promise<string> {
  const imagePromptMaxChars = Number(import.meta.env.VITE_IMAGE_PROMPT_MAX_CHARS || 1024);
  const truncatedText = text.length > imagePromptMaxChars ? text.substring(0, imagePromptMaxChars) : text;
  const imagePrompt = `https://image.pollinations.ai/prompt/${style} ${truncatedText}`;

  return imagePrompt;
}

export async function generateNarration(prompt: string, style: string = 'anime style'): Promise<{ text: string; imageUrl?: string }> {
  const messages = await getMessageHistory();
  messages.push({ role: 'user', content: prompt });
  
  const requestPayload = {
    model: import.meta.env.VITE_LLM_MODEL_NAME,
    messages,
    max_tokens: Number(import.meta.env.VITE_LLM_MAX_TOKENS || 1024),
    temperature: Number(import.meta.env.VITE_LLM_STORY_TEMPERATURE || 0.7),
  };

  const start = Date.now();
  const data = await requestCompletion(requestPayload);
  let content = data.choices[0].message.content;
  if (data.choices[0].finish_reason === 'length') {
    // Bound continuations and commit the prompt only after a complete request.
    const next = await requestCompletion({
      ...requestPayload,
      messages: [...messages, { role: 'assistant', content },
        { role: 'user', content: 'Continue and complete the last message.' }]
    });
    content += next.choices[0].message.content;
  }
  await rememberTurn(prompt, content);
  updateLastResponseTime(start, Date.now());
  return { text: content, imageUrl: await generateImageFromText(content, style) };
}
