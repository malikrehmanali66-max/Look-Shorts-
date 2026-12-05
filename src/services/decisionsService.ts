import { CommentModerationResult, DecisionAnalysis } from '../types';

export async function analyzeShortWithDecisions(payload: {
  title: string;
  caption: string;
  audioTitle: string;
  thumbnailBase64?: string;
  thumbnailMimeType?: string;
}): Promise<DecisionAnalysis> {
  const response = await fetch('/api/decisions/analyze-short', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error.length > 0
        ? data.error
        : `Decision check failed (${response.status}).`,
    );
  }

  return data as DecisionAnalysis;
}

export async function moderateCommentWithDecisions(
  text: string,
  shortTitle: string,
): Promise<CommentModerationResult> {
  const response = await fetch('/api/decisions/moderate-comment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, shortTitle }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error.length > 0
        ? data.error
        : `Comment check failed (${response.status}).`,
    );
  }

  return data as CommentModerationResult;
}
