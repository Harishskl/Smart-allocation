import { GoogleGenAI } from '@google/genai';

// Resolve Gemini API key — Vite exposes VITE_* vars via import.meta.env at runtime
// and also bakes them into process.env via the define block in vite.config.ts
const GEMINI_API_KEY: string =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GEMINI_API_KEY) ||
  ((globalThis as any).process?.env?.GEMINI_API_KEY) ||
  '';

function getClient(): GoogleGenAI {
  if (!GEMINI_API_KEY) {
    throw new Error('Gemini API key missing. Add VITE_GEMINI_API_KEY to .env');
  }
  return new GoogleGenAI({ apiKey: GEMINI_API_KEY });
}

/**
 * Analyzes a food image (base64) and returns AI description, quantity estimate, food type, and shelf life.
 */
export async function analyzeFoodImage(base64Image: string, mimeType: string = 'image/jpeg'): Promise<{
  description: string;
  estimatedQuantity: number;
  foodType: 'veg' | 'non-veg';
  shelfLifeHours: number;
  safetyNotes: string;
}> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: 'gemini-1.5-flash',
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: { mimeType, data: base64Image },
          },
          {
            text: `You are a food safety and logistics AI for a food surplus redistribution platform in India.
Analyze this food image and respond with ONLY valid JSON (no markdown, no code block) in this exact format:
{
  "description": "brief description of the food",
  "estimatedQuantity": <number of servings as integer>,
  "foodType": "veg" or "non-veg",
  "shelfLifeHours": <estimated hours until unsafe, integer>,
  "safetyNotes": "brief food safety advice"
}`,
          },
        ],
      },
    ],
  });

  const text = response.text?.trim() || '{}';
  try {
    // Strip potential markdown fences just in case
    const clean = text.replace(/```json?/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(clean);
    return {
      description: parsed.description || 'Mixed food items',
      estimatedQuantity: Math.max(1, parseInt(parsed.estimatedQuantity) || 10),
      foodType: parsed.foodType === 'non-veg' ? 'non-veg' : 'veg',
      shelfLifeHours: Math.max(1, parseInt(parsed.shelfLifeHours) || 4),
      safetyNotes: parsed.safetyNotes || 'Handle with care.',
    };
  } catch {
    return {
      description: 'Food item detected',
      estimatedQuantity: 10,
      foodType: 'veg',
      shelfLifeHours: 4,
      safetyNotes: 'Ensure food is stored safely.',
    };
  }
}

/**
 * Generates smart donor suggestions based on their historical data.
 */
export async function getDonorSuggestions(params: {
  totalUploads: number;
  successfulDeliveries: number;
  cancellations: number;
  foodType: string;
  nearestNgoName?: string;
  nearestNgoDistance?: number;
  ngoFoodPreference?: string;
}): Promise<{ wasteAlert: string; optimalNgo: string; bestPickupTime: string }> {
  const ai = getClient();
  const prompt = `You are a food logistics AI for a food surplus app in India.
A food donor has this profile:
- Total listings uploaded: ${params.totalUploads}
- Successful deliveries: ${params.successfulDeliveries}
- Cancellations: ${params.cancellations}
- Usually donates: ${params.foodType} food
- Nearest NGO: ${params.nearestNgoName || 'Unknown'} (${params.nearestNgoDistance?.toFixed(1) || '?'} km away), preference: ${params.ngoFoodPreference || 'any'}

Respond with ONLY valid JSON (no markdown) in this exact format:
{
  "wasteAlert": "One concise insight about reducing waste based on this donor profile (max 20 words)",
  "optimalNgo": "One sentence about which NGO to target and why (max 20 words)",
  "bestPickupTime": "One sentence about optimal pickup time (max 20 words)"
}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-1.5-flash',
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });
    const text = (response.text || '{}').replace(/```json?/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(text);
    return {
      wasteAlert: parsed.wasteAlert || 'Track your patterns to reduce waste.',
      optimalNgo: parsed.optimalNgo || 'Connect with your nearest NGO.',
      bestPickupTime: parsed.bestPickupTime || 'Evening hours tend to have more active volunteers.',
    };
  } catch {
    return {
      wasteAlert: 'Upload consistently to build trust and reduce waste.',
      optimalNgo: `Nearest NGO ${params.nearestNgoName || ''} is your best match.`,
      bestPickupTime: 'Volunteers are most active between 18:00 â€“ 21:00.',
    };
  }
}

/**
 * Generates demand prediction for an NGO.
 */
export async function getNgoDemandPrediction(params: {
  currentDemand: number;
  capacity: number;
  deliveredListings: number;
  pendingServings: number;
}): Promise<{ prediction: string; advice: string; urgency: 'low' | 'medium' | 'high' }> {
  const ai = getClient();
  const prompt = `You are a food logistics AI for an NGO receiving surplus food in India.
NGO current stats:
- Current demand: ${params.currentDemand} servings
- Max capacity: ${params.capacity} servings
- Food delivered so far today: ${params.deliveredListings} batches
- Pending food incoming: ${params.pendingServings} servings

Respond with ONLY valid JSON in this exact format:
{
  "prediction": "Short demand forecast for today (max 20 words)",
  "advice": "One actionable advice for the NGO (max 20 words)",
  "urgency": "low" or "medium" or "high"
}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-1.5-flash',
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });
    const text = (response.text || '{}').replace(/```json?/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(text);
    return {
      prediction: parsed.prediction || 'Stable demand expected today.',
      advice: parsed.advice || 'Keep capacity updated for accurate matching.',
      urgency: ['low', 'medium', 'high'].includes(parsed.urgency) ? parsed.urgency : 'medium',
    };
  } catch {
    return {
      prediction: 'Demand likely to remain steady today.',
      advice: 'Update your current demand slider for best matching.',
      urgency: 'medium',
    };
  }
}

/**
 * Chat with the food logistics AI assistant.
 */
export async function chatWithGemini(
  message: string,
  history: { role: 'user' | 'model'; text: string }[]
): Promise<string> {
  const ai = getClient();

  if (!GEMINI_API_KEY) {
    return 'FoodAI is not configured. Please set the GEMINI_API_KEY.';
  }

  const systemContext = `You are FoodAI, a helpful assistant for "Smart Allocation" â€” a food surplus redistribution platform in India that uses AI to connect food donors with NGOs via volunteers. 
Help donors, volunteers, and NGOs with food logistics, how the platform works, redistribution advice, and food safety tips.
Keep all responses to 2-4 sentences. Be concise, friendly, and action-oriented.`;

  // Build conversation turns properly
  const turns: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];

  // First turn always carries the system context
  if (history.length === 0) {
    turns.push({ role: 'user', parts: [{ text: systemContext + '\n\nQuestion: ' + message }] });
  } else {
    turns.push({ role: 'user', parts: [{ text: systemContext + '\n\nQuestion: ' + history[0].text }] });
    for (let i = 1; i < history.length; i++) {
      turns.push({ role: history[i].role, parts: [{ text: history[i].text }] });
    }
    turns.push({ role: 'user', parts: [{ text: message }] });
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-1.5-flash',
      contents: turns,
    });
    const text = response.text?.trim();
    if (!text) return 'I could not generate a response. Please ask again.';
    return text;
  } catch (e: any) {
    console.error('Gemini chat error:', e?.message || e);
    if ((e?.message || '').includes('API_KEY') || (e?.message || '').includes('invalid')) {
      return 'FoodAI: API key issue detected. Please check your configuration.';
    }
    return 'FoodAI is temporarily unavailable. Please try again in a moment.';
  }
}

