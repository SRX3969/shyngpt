const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

async function callGemini({ apiKey, model, contents, systemInstruction, generationConfig }) {
  const targetModel = model || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `${GEMINI_BASE}/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents,
    ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
    ...(generationConfig ? { generationConfig } : {}),
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `Gemini API returned HTTP ${response.status}`;
    const err = new Error(errMsg);
    err.status = response.status;
    throw err;
  }

  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';

  return text;
}

export async function runGeneralChat({ apiKey, model, messages, style = 'simple' }) {
  const styleDirective =
    style === 'exam'
      ? 'Format answers as crisp, structured exam-revision bullet points with bold key terms and brief takeaways.'
      : 'Explain clearly in plain, accessible language with short paragraphs, concrete examples, and clean formatting.';

  const systemInstruction = `You are ShynGPT, a clear and helpful AI study assistant. ${styleDirective}`;

  const contents = (messages || []).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const text = await callGemini({
    apiKey,
    model,
    systemInstruction,
    contents,
    generationConfig: {
      temperature: 0.5,
      maxOutputTokens: 2048,
    },
  });

  return text;
}

export async function runGroundedNotesQA({
  apiKey,
  model,
  question,
  rankedChunks,
  history = [],
  style = 'simple',
}) {
  const passageBlock = rankedChunks
    .map((c) => `[${c.id}] (${c.heading})\n${c.text}`)
    .join('\n\n---\n\n');

  const styleGuide =
    style === 'exam'
      ? 'Write concise exam-ready bullet points with bolded key terms.'
      : 'Write a clear, easy-to-understand explanation in plain language.';

  const systemInstruction = `You are ShynGPT's Notes Proof study engine.
Your ONLY knowledge source is the numbered note passages provided below.
Rules:
1. Answer ONLY using facts explicitly stated in the numbered passages. Do NOT use outside knowledge.
2. Attach inline citation tags like [1] or [2] immediately after every claim they support, matching the exact passage numbers.
3. If the passages do not contain enough information to answer the user's question accurately, set "grounded": false and leave "answer": "".
4. ${styleGuide}
5. Return valid JSON matching this schema:
{
  "grounded": boolean,
  "answer": string,
  "citations": [{ "id": number, "quote": string }],
  "followUps": [string, string]
}`;

  const recentHistory = history
    .slice(-4)
    .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'Student'}: ${m.content}`)
    .join('\n');

  const userPrompt = `${recentHistory ? `Recent context:\n${recentHistory}\n\n` : ''}Uploaded note passages:\n\n${passageBlock}\n\nStudent question: ${question}`;

  const raw = await callGemini({
    apiKey,
    model,
    systemInstruction,
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      maxOutputTokens: 1600,
    },
  });

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
  }

  if (!parsed || typeof parsed.grounded !== 'boolean') {
    throw new Error('Could not parse structured citation response from Gemini.');
  }

  const validIds = new Set(rankedChunks.map((c) => c.id));
  const citations = Array.isArray(parsed.citations)
    ? parsed.citations
        .filter((c) => validIds.has(Number(c.id)))
        .map((c) => ({ id: Number(c.id), quote: String(c.quote || '').slice(0, 220) }))
    : [];

  return {
    grounded: parsed.grounded && Boolean((parsed.answer || '').trim()),
    mode: 'gemini',
    answer: (parsed.answer || '').trim(),
    citations,
    followUps: Array.isArray(parsed.followUps) ? parsed.followUps.slice(0, 3).map(String) : [],
  };
}

export async function generateNoteQuiz({ apiKey, model, chunks }) {
  const selected = chunks.slice(0, 8);
  const passageBlock = selected.map((c) => `[${c.id}] (${c.heading})\n${c.text}`).join('\n\n');

  const systemInstruction = `Create 4 concise active-recall study flashcards strictly from the numbered passages.
Return valid JSON:
{
  "cards": [
    { "passageId": number, "question": string, "hint": string, "answer": string }
  ]
}`;

  const raw = await callGemini({
    apiKey,
    model,
    systemInstruction,
    contents: [{ role: 'user', parts: [{ text: passageBlock }] }],
    generationConfig: {
      temperature: 0.35,
      responseMimeType: 'application/json',
      maxOutputTokens: 1200,
    },
  });

  const parsed = JSON.parse(raw);
  const validIds = new Set(selected.map((c) => c.id));
  const cards = Array.isArray(parsed?.cards)
    ? parsed.cards.map((card) => ({
        passageId: validIds.has(Number(card.passageId)) ? Number(card.passageId) : selected[0]?.id || 1,
        question: String(card.question || ''),
        hint: String(card.hint || ''),
        answer: String(card.answer || ''),
      }))
    : [];

  return cards.filter((c) => c.question && c.answer);
}
