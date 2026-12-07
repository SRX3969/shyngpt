import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { createRequire } from 'node:module';
import {
  chunkNoteContent,
  rankPassages,
  buildLocalGroundedAnswer,
  buildLocalQuiz,
} from './retrieval.mjs';
import {
  runGeneralChat,
  runGroundedNotesQA,
  generateNoteQuiz,
} from './gemini.mjs';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(filename) {
  const fullPath = path.join(rootDir, filename);
  if (!fs.existsSync(fullPath)) return;
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

app.use(express.json({ limit: '2mb' }));

function resolveApiKey(req) {
  const headerKey = req.headers['x-gemini-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  return (process.env.GEMINI_API_KEY || '').trim();
}

function resolveModel(req) {
  const bodyModel = req.body?.model;
  if (typeof bodyModel === 'string' && bodyModel.trim()) {
    return bodyModel.trim();
  }
  return (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    defaultModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
  });
});

app.post('/api/chunk', (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({ error: 'Note content is required.' });
  }
  const chunks = chunkNoteContent(content);
  return res.json({ chunks });
});

app.post('/api/parse-file', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Please select a .txt, .md, or .pdf file.' });
    }

    const ext = path.extname(file.originalname).toLowerCase();
    let text = '';

    if (ext === '.pdf') {
      const parsed = await pdfParse(file.buffer);
      text = parsed.text || '';
    } else if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
      text = file.buffer.toString('utf8');
    } else {
      return res.status(400).json({ error: 'Unsupported file type. Use .pdf, .md, or .txt.' });
    }

    const cleaned = text.replace(/\u0000/g, '').trim();
    if (!cleaned) {
      return res.status(400).json({ error: 'No readable text was found inside that file.' });
    }

    const title = path.basename(file.originalname, ext).replace(/[-_]+/g, ' ').trim() || 'Uploaded Notes';
    const chunks = chunkNoteContent(cleaned);
    return res.json({ title, content: cleaned, chunks });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to read uploaded file.' });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(401).json({
        error: 'Add your free Gemini API key in Settings (or .env.local) to use general ShynGPT chat.',
      });
    }

    const { messages, style } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required.' });
    }

    const reply = await runGeneralChat({
      apiKey,
      model: resolveModel(req),
      messages,
      style,
    });

    return res.json({ reply, mode: 'gemini' });
  } catch (err) {
    const status = err.status === 401 || err.status === 403 ? 401 : err.status || 500;
    return res.status(status).json({ error: err.message || 'Gemini request failed.' });
  }
});

app.post('/api/notes-proof', async (req, res) => {
  try {
    const { question, content, history = [], style = 'simple', allowGeneralFallback = false } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Question is required.' });
    }
    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Select or upload a note first.' });
    }

    const chunks = chunkNoteContent(content);
    const { rankedChunks, hasStrongEvidence } = rankPassages(question, chunks, 5);
    const apiKey = resolveApiKey(req);

    if (allowGeneralFallback && apiKey) {
      const answer = await runGeneralChat({
        apiKey,
        model: resolveModel(req),
        messages: [{ role: 'user', content: question }],
        style,
      });
      return res.json({
        grounded: false,
        ungroundedFallback: true,
        mode: 'gemini-general',
        answer,
        citations: [],
        followUps: [],
        retrieved: rankedChunks,
      });
    }

    if (!hasStrongEvidence || rankedChunks.length === 0) {
      return res.json({
        grounded: false,
        mode: apiKey ? 'gemini' : 'local-fallback',
        answer: '',
        citations: [],
        followUps: [],
        retrieved: rankedChunks,
      });
    }

    if (!apiKey) {
      const localResult = buildLocalGroundedAnswer(question, rankedChunks, hasStrongEvidence, style);
      return res.json({
        ...localResult,
        retrieved: rankedChunks,
      });
    }

    const geminiResult = await runGroundedNotesQA({
      apiKey,
      model: resolveModel(req),
      question,
      rankedChunks,
      history,
      style,
    });

    return res.json({
      ...geminiResult,
      retrieved: rankedChunks,
    });
  } catch (err) {
    const status = err.status === 401 || err.status === 403 ? 401 : err.status || 500;
    return res.status(status).json({ error: err.message || 'Notes Proof query failed.' });
  }
});

app.post('/api/quiz', async (req, res) => {
  try {
    const { content } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Select or upload a note first.' });
    }

    const chunks = chunkNoteContent(content);
    const apiKey = resolveApiKey(req);

    if (!apiKey) {
      return res.json({
        cards: buildLocalQuiz(chunks, 4),
        mode: 'local-fallback',
      });
    }

    const cards = await generateNoteQuiz({
      apiKey,
      model: resolveModel(req),
      chunks,
    });

    return res.json({ cards, mode: 'gemini' });
  } catch (err) {
    const status = err.status || 500;
    return res.status(status).json({ error: err.message || 'Quiz generation failed.' });
  }
});

const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`ShynGPT API listening on http://localhost:${port}`);
});
