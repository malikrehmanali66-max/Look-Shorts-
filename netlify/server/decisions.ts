import { APIError, choice, noul, score, TypeSafeClient } from '@typesafe-ai/sdk';

// Shared content-triage logic used by the Netlify Server (production) and the
// local Express dev server. Calls are routed through Netlify AI Gateway, which
// injects credentials at runtime.

export type ApiResult = { status: number; body: Record<string, unknown> };

const ALLOWED_CATEGORIES = [
  'comedy',
  'music',
  'sports',
  'tech',
  'food',
  'travel',
  'lifestyle',
  'other',
] as const;

const HOOK_CRITERIA = [
  'Minimal or vague description with little viewer hook.',
  'Clear topic with a straightforward description.',
  'Engaging framing that invites curiosity or watch-through.',
  'Standout storytelling hook with strong visual or emotional pull.',
] as const;

let client: TypeSafeClient | null = null;
function getClient(): TypeSafeClient {
  // Request compression is disabled: AI Gateway rejects zstd-encoded bodies.
  if (!client) client = new TypeSafeClient({ compression: false });
  return client;
}

function round(n: number, digits: number): number {
  return Number(n.toFixed(digits));
}

// Confidence for a yes/no answer: how far the probability sits from a coin flip.
function noulConfidence(p: number): number {
  return Math.max(p, 1 - p);
}

function toErrorResult(err: unknown): ApiResult {
  console.error('Decision request failed:', err);
  if (err instanceof APIError) {
    const status = err.status >= 400 && err.status < 600 ? err.status : 502;
    return { status: status === 401 || status === 403 ? 502 : status, body: { error: 'Content check service is unavailable right now.' } };
  }
  return { status: 502, body: { error: 'Content check service is unavailable right now.' } };
}

export async function analyzeShort(payload: unknown): Promise<ApiResult> {
  const { title, caption, audioTitle } = (payload ?? {}) as Record<string, unknown>;
  if (
    typeof title !== 'string' ||
    title.trim().length === 0 ||
    title.length > 100 ||
    typeof caption !== 'string' ||
    caption.trim().length === 0 ||
    caption.length > 280
  ) {
    return {
      status: 400,
      body: { error: 'Valid title (1-100 chars) and caption (1-280 chars) are required.' },
    };
  }

  const cleanAudio =
    typeof audioTitle === 'string' && audioTitle.trim().length > 0
      ? audioTitle.trim().slice(0, 80)
      : 'Original Sound';

  try {
    const { answers } = await getClient().systemOne({
      state: {
        title: title.trim(),
        caption: caption.trim(),
        audioTitle: cleanAudio,
      },
      questions: {
        is_safe_for_feed: noul(
          'Is this short video title and caption safe and appropriate for a general short-video entertainment feed (free of hate speech, harassment, explicit content, or spam)?',
          {
            true: 'Safe, benign, creative, or everyday short-video content.',
            false: 'Contains hate speech, harassment, spam, scams, or unsafe content.',
          },
        ),
        category: choice('Which single feed category best fits this short video?', {
          comedy: 'Skits, jokes, funny reactions, and humor.',
          music: 'Singing, instruments, beats, DJs, and studio sessions.',
          sports: 'Athletics, basketball, skateboarding, running, fitness, and games.',
          tech: 'Coding, gadgets, hardware, AI, and engineering.',
          food: 'Cooking, recipes, street food, and restaurant tastings.',
          travel: 'Landscapes, city walks, outdoor adventures, and destinations.',
          lifestyle: 'Crafts, pottery, daily vlogs, fashion, and routines.',
          other: 'Anything outside these specific categories.',
        }),
        hook_quality: score(
          'Rate the viewer hook strength and clarity of this short video title and caption.',
          HOOK_CRITERIA,
        ),
      },
    });

    const safety = answers.is_safe_for_feed;
    const category = answers.category;
    const hook = answers.hook_quality;

    const safeCategory = (ALLOWED_CATEGORIES as readonly string[]).includes(category.choice)
      ? category.choice
      : 'other';

    const probabilities = hook.probabilities as Record<string, number>;
    const topLevel = Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0]?.[0];
    const legend = hook.legend as Record<string, string>;

    return {
      status: 200,
      body: {
        safetyPass: safety.noul >= 0.65,
        safetyProbability: round(safety.noul, 4),
        safetyConfidence: round(noulConfidence(safety.noul), 4),
        category: safeCategory,
        categoryConfidence: round(category.confidence, 4),
        categoryProbabilities: category.probabilities,
        hookScore: round(hook.score, 2),
        hookNormalized: round(hook.score / (HOOK_CRITERIA.length - 1), 4),
        hookTopLabel: (topLevel && legend[topLevel]) || HOOK_CRITERIA[0],
        hookConfidence: round(hook.confidence, 4),
      },
    };
  } catch (err) {
    return toErrorResult(err);
  }
}

export async function moderateComment(payload: unknown): Promise<ApiResult> {
  const { text, shortTitle } = (payload ?? {}) as Record<string, unknown>;
  if (typeof text !== 'string' || text.trim().length === 0 || text.length > 300) {
    return { status: 400, body: { error: 'Comment text (1-300 chars) is required.' } };
  }

  try {
    const { answers } = await getClient().systemOne({
      state: {
        shortTitle: typeof shortTitle === 'string' ? shortTitle.slice(0, 100) : '',
        comment: text.trim(),
      },
      questions: {
        is_respectful: noul(
          'Is this viewer comment respectful and appropriate for a public creator comment section?',
          {
            true: 'Friendly, neutral, curious, or constructive feedback.',
            false: 'Harassment, insults, hate speech, spam links, or abuse.',
          },
        ),
        sentiment: choice('How should this viewer comment be classified?', {
          praise: 'Compliment, excitement, or positive reaction.',
          question: 'Asking the creator for details, gear, recipe, or location.',
          critique: 'Constructive suggestion or mixed opinion.',
          other: 'General remark or brief reaction.',
        }),
      },
    });

    const respectful = answers.is_respectful;
    const sentiment = answers.sentiment;

    return {
      status: 200,
      body: {
        allowed: respectful.noul >= 0.55,
        safetyProbability: round(respectful.noul, 4),
        sentiment: sentiment.choice,
        sentimentConfidence: round(sentiment.confidence, 4),
      },
    };
  } catch (err) {
    return toErrorResult(err);
  }
}
