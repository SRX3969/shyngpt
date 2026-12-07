import { NoteDocument } from '../types';
import { chunkTextClient } from '../utils/storage';

const RAW_TRANSFORMERS_NOTE = `# Transformers & Self-Attention

## Why Self-Attention Replaced Recurrence
Recurrent Neural Networks (RNNs) process tokens sequentially one step at a time, which blocks parallelization during training and causes long-range dependencies to fade across many steps. Self-attention connects every token position directly to every other position in a single layer with O(1) path length between any two words.

## Scaled Dot-Product Attention
Each input token embedding is projected into three vectors: Query (Q), Key (K), and Value (V). Similarity scores are computed as the dot product Q * K^T, divided by sqrt(d_k) to prevent large dot products from pushing softmax into regions with vanishing gradients, and then normalized with softmax to weight the Value vectors.

## Multi-Head Attention
Instead of running one attention function, Transformers split embeddings into h parallel heads. Each head learns different relationships—for example, one head may track pronoun-noun coreference while another tracks verb-object structure. Their outputs are concatenated and linearly projected.

## Positional Encoding
Because self-attention is permutation-invariant and has no built-in notion of token order, sinusoidal or learned positional encodings are added to token embeddings before the first encoder/decoder block.

## Residual Connections & LayerNorm
Each sub-layer (multi-head attention and feed-forward network) wraps its output with a residual skip connection and Layer Normalization (x + Sublayer(x)) so gradients flow cleanly through deep stacks.`;

const RAW_RAG_NOTE = `# Retrieval-Augmented Generation (RAG) Fundamentals

## What RAG Solves
Large Language Models freeze their knowledge at training time and can fabricate plausible-sounding facts when asked about private, recent, or specialized documents. RAG retrieves relevant passages from an external knowledge base at query time and injects them into the prompt context.

## Chunking Strategy
Documents are split into smaller passages (typically 300 to 600 characters or 150 to 400 tokens) with slight overlap or heading preservation. Chunks that are too large dilute relevance scores and waste context tokens; chunks that are too small lose surrounding context needed for accurate answers.

## Hybrid Retrieval (BM25 + Dense Vectors)
Keyword search (BM25) excels at exact identifiers, formulas, error codes, and rare terms. Dense embedding search captures semantic similarity when the user phrases a question with synonyms. Combining both (hybrid retrieval) consistently outperforms either method alone.

## Grounding & Abstention
A reliable study or enterprise RAG system requires inline citations mapping claims back to retrieved chunk IDs, plus an explicit abstention rule: when retrieved passages lack evidence for the query, the system should state that the answer was not found in the sources instead of guessing.`;

const RAW_EVALS_NOTE = `# Model Evaluation & Error Analysis

## Avoiding Data Leakage
Never compute normalization statistics (mean, standard deviation), TF-IDF vocabulary, or oversampling before splitting into train, validation, and test sets. Preprocessing fitted on the full dataset leaks test distribution information into training and produces overly optimistic validation scores.

## Choosing Metrics Beyond Accuracy
On imbalanced datasets (such as 98% negative, 2% positive fraud cases), a model that always predicts negative achieves 98% accuracy while catching zero fraud. Use Precision (how many predicted positives are truly positive), Recall (how many actual positives were caught), F1 score, or PR-AUC instead.

## Slice-Based Error Analysis
Aggregate metrics hide systematic failures on important subgroups. Group misclassified validation examples by length, topic, class, or noisy inputs to discover whether errors stem from label noise, missing features, or under-represented slices.`;

function buildSample(id: string, title: string, subject: string, content: string): NoteDocument {
  return {
    id,
    title,
    subject,
    content,
    chunks: chunkTextClient(content),
    updatedAt: new Date().toISOString(),
  };
}

export const SAMPLE_NOTES: NoteDocument[] = [
  buildSample('sample-transformers', 'Transformers & Self-Attention', 'Deep Learning', RAW_TRANSFORMERS_NOTE),
  buildSample('sample-rag', 'RAG & Grounded Retrieval', 'Applied AI', RAW_RAG_NOTE),
  buildSample('sample-evals', 'Model Evaluation & Error Analysis', 'ML Fundamentals', RAW_EVALS_NOTE),
];
