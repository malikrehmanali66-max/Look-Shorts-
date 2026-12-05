import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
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

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractApiError(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const anyErr = err as { status?: number; message?: string; error?: { message?: string } };
    const status = typeof anyErr.status === 'number' && anyErr.status >= 400 ? anyErr.status : 500;
    const message = anyErr.error?.message || anyErr.message || 'Decisions API request failed.';
    return { status, message };
  }
  return { status: 500, message: String(err) };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.post('/api/decisions/analyze-short', async (req, res) => {
    try {
      const { title, caption, audioTitle, thumbnailBase64, thumbnailMimeType } = req.body ?? {};
      if (
        typeof title !== 'string' ||
        title.trim().length === 0 ||
        title.length > 100 ||
        typeof caption !== 'string' ||
        caption.trim().length === 0 ||
        caption.length > 280
      ) {
        return res.status(400).json({
          error: 'Valid title (1-100 chars) and caption (1-280 chars) are required.',
        });
      }

      const cleanAudio =
        typeof audioTitle === 'string' && audioTitle.trim().length > 0
          ? audioTitle.trim().slice(0, 80)
          : 'Original Sound';

      const decisionsAi = getDecisionsClient();

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; data: string; mime_type: string; resolution: 'low' }
      > = [
        {
          type: 'text',
          text: JSON.stringify({
            title: title.trim(),
            caption: caption.trim(),
            audioTitle: cleanAudio,
          }),
        },
      ];

      if (
        typeof thumbnailBase64 === 'string' &&
        thumbnailBase64.length > 0 &&
        thumbnailBase64.length < 4_000_000 &&
        typeof thumbnailMimeType === 'string' &&
        /^image\/(jpeg|png|webp)$/.test(thumbnailMimeType)
      ) {
        inputBlocks.push({
          type: 'image',
          data: thumbnailBase64,
          mime_type: thumbnailMimeType,
          resolution: 'low',
        });
      }

      const hookCriteria = [
        'Minimal or vague description with little viewer hook.',
        'Clear topic with a straightforward description.',
        'Engaging framing that invites curiosity or watch-through.',
        'Standout storytelling hook with strong visual or emotional pull.',
      ];

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: inputBlocks,
        questions: {
          is_safe_for_feed: {
            type: 'noul',
            instructions:
              'Is this short video title, caption, and visual safe and appropriate for a general short-video entertainment feed (free of hate speech, harassment, explicit content, or spam)?',
            criteria: {
              true_description: 'Safe, benign, creative, or everyday short-video content.',
              false_description: 'Contains hate speech, harassment, spam, scams, or unsafe content.',
            },
          },
          category: {
            type: 'choice',
            instructions: 'Which single feed category best fits this short video?',
            criteria: {
              comedy: 'Skits, jokes, funny reactions, and humor.',
              music: 'Singing, instruments, beats, DJs, and studio sessions.',
              sports: 'Athletics, basketball, skateboarding, running, fitness, and games.',
              tech: 'Coding, gadgets, hardware, AI, and engineering.',
              food: 'Cooking, recipes, street food, and restaurant tastings.',
              travel: 'Landscapes, city walks, outdoor adventures, and destinations.',
              lifestyle: 'Crafts, pottery, daily vlogs, fashion, and routines.',
              other: 'Anything outside these specific categories.',
            },
          },
          hook_quality: {
            type: 'score',
            instructions:
              'Rate the viewer hook strength and clarity of this short video title and caption.',
            criteria: hookCriteria,
          },
        },
      });

      if (!result.answers) {
        return res.status(400).json({
          error: 'Content could not be evaluated due to safety filtering.',
          promptFeedback: result.prompt_feedback ?? null,
        });
      }

      const safetyAns = result.answers.is_safe_for_feed;
      const categoryAns = result.answers.category;
      const hookAns = result.answers.hook_quality;

      if (
        safetyAns?.type !== 'noul' ||
        categoryAns?.type !== 'choice' ||
        hookAns?.type !== 'score'
      ) {
        return res.status(502).json({
          error: 'Incomplete decision response returned by Gemini Decision 1.',
        });
      }

      const safeCategory = (ALLOWED_CATEGORIES as readonly string[]).includes(categoryAns.choice)
        ? categoryAns.choice
        : 'other';

      const topLevel = Object.entries(hookAns.probabilities).sort(([, a], [, b]) => b - a)[0]?.[0];

      return res.json({
        safetyPass: safetyAns.noul >= 0.65,
        safetyProbability: Number(safetyAns.noul.toFixed(4)),
        safetyConfidence: Number(safetyAns.confidence.toFixed(4)),
        category: safeCategory,
        categoryConfidence: Number(categoryAns.confidence.toFixed(4)),
        categoryProbabilities: categoryAns.probabilities,
        hookScore: Number(hookAns.score.toFixed(2)),
        hookNormalized: Number((hookAns.score / (hookCriteria.length - 1)).toFixed(4)),
        hookTopLabel: topLevel ? hookAns.legend[topLevel] : hookCriteria[0],
        hookConfidence: Number(hookAns.confidence.toFixed(4)),
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/decisions/moderate-comment', async (req, res) => {
    try {
      const { text, shortTitle } = req.body ?? {};
      if (typeof text !== 'string' || text.trim().length === 0 || text.length > 300) {
        return res.status(400).json({
          error: 'Comment text (1-300 chars) is required.',
        });
      }

      const decisionsAi = getDecisionsClient();

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: [
          {
            type: 'text',
            text: JSON.stringify({
              shortTitle: typeof shortTitle === 'string' ? shortTitle.slice(0, 100) : '',
              comment: text.trim(),
            }),
          },
        ],
        questions: {
          is_respectful: {
            type: 'noul',
            instructions:
              'Is this viewer comment respectful and appropriate for a public creator comment section?',
            criteria: {
              true_description: 'Friendly, neutral, curious, or constructive feedback.',
              false_description: 'Harassment, insults, hate speech, spam links, or abuse.',
            },
          },
          sentiment: {
            type: 'choice',
            instructions: 'How should this viewer comment be classified?',
            criteria: {
              praise: 'Compliment, excitement, or positive reaction.',
              question: 'Asking the creator for details, gear, recipe, or location.',
              critique: 'Constructive suggestion or mixed opinion.',
              other: 'General remark or brief reaction.',
            },
          },
        },
      });

      if (!result.answers) {
        return res.status(400).json({
          error: 'Comment could not be evaluated due to safety filtering.',
          promptFeedback: result.prompt_feedback ?? null,
        });
      }

      const respectfulAns = result.answers.is_respectful;
      const sentimentAns = result.answers.sentiment;

      if (respectfulAns?.type !== 'noul' || sentimentAns?.type !== 'choice') {
        return res.status(502).json({
          error: 'Incomplete moderation response returned by Gemini Decision 1.',
        });
      }

      return res.json({
        allowed: respectfulAns.noul >= 0.55,
        safetyProbability: Number(respectfulAns.noul.toFixed(4)),
        sentiment: sentimentAns.choice,
        sentimentConfidence: Number(sentimentAns.confidence.toFixed(4)),
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Look Shorts server running at http://localhost:${PORT}`);
  });
}

startServer();
