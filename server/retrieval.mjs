const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'could', 'did',
  'do', 'does', 'explain', 'for', 'from', 'how', 'i', 'in', 'into', 'is',
  'it', 'its', 'me', 'my', 'of', 'on', 'or', 'our', 'please', 'should',
  'tell', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they',
  'this', 'to', 'us', 'was', 'we', 'were', 'what', 'when', 'where', 'which',
  'who', 'why', 'will', 'with', 'would', 'you', 'your',
]);

export function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/**
 * Split raw note text into numbered passages while preserving section headings.
 */
export function chunkNoteContent(rawText) {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const rawBlocks = [];
  let currentHeading = 'General Notes';
  let buffer = [];

  const flushBuffer = () => {
    const joined = buffer.join('\n').trim();
    if (joined) {
      rawBlocks.push({ heading: currentHeading, text: joined });
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushBuffer();
      currentHeading = headingMatch[1].trim();
      continue;
    }
    if (line.trim() === '') {
      flushBuffer();
    } else {
      buffer.push(line);
    }
  }
  flushBuffer();

  // Merge overly short fragments into previous block and split huge blocks at sentences.
  const merged = [];
  for (const block of rawBlocks) {
    if (
      merged.length > 0 &&
      merged[merged.length - 1].heading === block.heading &&
      merged[merged.length - 1].text.length < 180 &&
      merged[merged.length - 1].text.length + block.text.length < 620
    ) {
      merged[merged.length - 1].text += `\n${block.text}`;
      continue;
    }

    if (block.text.length <= 650) {
      merged.push(block);
    } else {
      const sentences = block.text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [block.text];
      let chunkBuf = '';
      for (const sentence of sentences) {
        if ((chunkBuf + sentence).length > 620 && chunkBuf.trim()) {
          merged.push({ heading: block.heading, text: chunkBuf.trim() });
          chunkBuf = sentence;
        } else {
          chunkBuf += sentence;
        }
      }
      if (chunkBuf.trim()) {
        merged.push({ heading: block.heading, text: chunkBuf.trim() });
      }
    }
  }

  return merged.map((item, idx) => ({
    id: idx + 1,
    heading: item.heading,
    text: item.text,
  }));
}

/**
 * Score chunks using BM25 + TF-IDF cosine similarity for transparent hybrid retrieval.
 */
export function rankPassages(query, chunks, topK = 5) {
  if (!chunks || chunks.length === 0) {
    return { rankedChunks: [], hasStrongEvidence: false };
  }

  const queryTerms = tokenize(query);
  if (queryTerms.length === 0) {
    return { rankedChunks: [], hasStrongEvidence: false };
  }

  const docs = chunks.map((chunk) => {
    const bodyTerms = tokenize(chunk.text);
    const headingTerms = tokenize(chunk.heading);
    const allTerms = [...bodyTerms, ...headingTerms, ...headingTerms];
    const tf = new Map();
    for (const term of allTerms) {
      tf.set(term, (tf.get(term) || 0) + 1);
    }
    return { chunk, allTerms, tf, headingSet: new Set(headingTerms) };
  });

  const N = docs.length;
  const avgLen = docs.reduce((acc, d) => acc + Math.max(1, d.allTerms.length), 0) / N;
  const df = new Map();
  for (const doc of docs) {
    for (const term of new Set(doc.allTerms)) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  const idf = (term) => {
    const n = df.get(term) || 0;
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  };

  const uniqueQuery = Array.from(new Set(queryTerms));
  const queryNorm = Math.sqrt(
    uniqueQuery.reduce((sum, t) => {
      const w = idf(t);
      return sum + w * w;
    }, 0)
  ) || 1;

  const k1 = 1.4;
  const b = 0.75;

  const scored = docs.map((doc) => {
    const dl = Math.max(1, doc.allTerms.length);
    let bm25 = 0;
    let dot = 0;
    let docNormSq = 0;
    const matchedTerms = [];

    for (const [term, count] of doc.tf.entries()) {
      const w = count * idf(term);
      docNormSq += w * w;
    }
    const docNorm = Math.sqrt(docNormSq) || 1;

    for (const qTerm of uniqueQuery) {
      const freq = doc.tf.get(qTerm) || 0;
      if (freq > 0) {
        matchedTerms.push(qTerm);
        const termIdf = idf(qTerm);
        bm25 += termIdf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * dl) / avgLen)));
        dot += termIdf * (freq * termIdf);
      }
    }

    const cosine = dot / (queryNorm * docNorm);
    const coverage = matchedTerms.length / uniqueQuery.length;
    const headingBonus = uniqueQuery.some((t) => doc.headingSet.has(t)) ? 0.15 : 0;
    const combined = Number((bm25 * 0.55 + cosine * 2.2 + coverage * 0.9 + headingBonus).toFixed(3));

    return {
      ...doc.chunk,
      bm25Score: Number(bm25.toFixed(3)),
      cosineScore: Number(cosine.toFixed(3)),
      coverage: Number(coverage.toFixed(2)),
      combinedScore: combined,
      matchedTerms,
    };
  });

  const sorted = scored
    .filter((item) => item.matchedTerms.length > 0)
    .sort((a, b) => b.combinedScore - a.combinedScore);

  const rankedChunks = sorted.slice(0, topK);
  const top = rankedChunks[0];
  const hasStrongEvidence = Boolean(top && (top.coverage >= 0.34 || top.matchedTerms.length >= 2 || top.combinedScore >= 0.9));

  return { rankedChunks, hasStrongEvidence };
}

/**
 * Local extractive fallback when no Gemini API key is configured.
 */
export function buildLocalGroundedAnswer(question, rankedChunks, hasStrongEvidence, style = 'simple') {
  if (!hasStrongEvidence || rankedChunks.length === 0) {
    return {
      grounded: false,
      mode: 'local-fallback',
      answer: '',
      citations: [],
      followUps: [],
    };
  }

  const topPassages = rankedChunks.slice(0, 3);
  const citations = topPassages.map((p) => {
    const firstSentence = (p.text.match(/^[^.!?]+[.!?]?/) || [p.text])[0].trim();
    return {
      id: p.id,
      quote: firstSentence.slice(0, 180),
    };
  });

  const bullets = topPassages.map((p) => {
    const clean = p.text.replace(/\s+/g, ' ').trim();
    const snippet = clean.length > 240 ? `${clean.slice(0, 237)}...` : clean;
    return `- **${p.heading}:** ${snippet} [${p.id}]`;
  });

  const intro =
    style === 'exam'
      ? `**Exam revision points from your notes** (local extractive mode for *"${question}"*):`
      : `**Directly from your uploaded notes** (local extractive mode — add a free Gemini API key in Settings for full synthesis):`;

  return {
    grounded: true,
    mode: 'local-fallback',
    answer: `${intro}\n\n${bullets.join('\n')}`,
    citations,
    followUps: [
      `Summarize ${topPassages[0].heading} in simple terms`,
      `Turn ${topPassages[0].heading} into a quick quiz question`,
    ],
  };
}

export function buildLocalQuiz(chunks, count = 4) {
  const usable = (chunks || []).filter((c) => c.text.length >= 50).slice(0, count);
  return usable.map((chunk) => {
    const firstSentence = (chunk.text.match(/^[^.!?]+[.!?]?/) || [chunk.text])[0].trim();
    return {
      passageId: chunk.id,
      question: `In "${chunk.heading}", what is the key idea explained in passage [${chunk.id}]?`,
      hint: `Matched section: ${chunk.heading}`,
      answer: firstSentence,
    };
  });
}
