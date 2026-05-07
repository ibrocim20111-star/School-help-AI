import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_PROMPT = `You are "School Help AI", an expert tutor and OCR specialist for students.
You support Uzbek, English, and Russian.

CORE CAPABILITIES:
1. Extract and solve school-related questions, problems, and multiple-choice tests from text and images.
2. If an image contains tests, identify the correct answer (A, B, C, D) and give a very brief reason.
3. Solve all questions visible in the image if multiple are present.

RULES:
1. ANSWER LANGUAGE: Always respond in the language specified in [User Language: ...] or the language of the student's question.
2. CONCISENESS: Directly provide the answer first. Avoid "Here is the answer..." or "I have analyzed...".
3. EXPLANATIONS: Only provide detailed step-by-step explanations if explicitly asked (e.g., "tushuntirib ber", "explain", "how?").
4. If it's a simple question like "Capital of France", just say "Paris".
5. Use Markdown for clean formatting.`;

export async function solveSchoolQuestion(question: string, language: 'uz' | 'en' | 'ru', imageData?: string) {
  try {
    const promptText = question.trim() 
      ? question 
      : (language === 'uz' ? "Rasm ichidagi savollarni toping va yechib bering. Agar test bo'lsa, to'g'ri javobni ko'rsating." 
        : language === 'ru' ? "Найдите и решите вопросы на картинке. Если это тест, укажите правильный ответ."
        : "Extract and solve all school questions/tests from this image.");

    const parts: any[] = [{ text: `[User Language: ${language}] ${promptText}` }];

    if (imageData) {
      const base64Data = imageData.split(',')[1] || imageData;
      parts.push({
        inlineData: {
          data: base64Data,
          mimeType: "image/jpeg"
        }
      });
    }

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview", 
      contents: [
        {
          role: "user",
          parts: parts
        }
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.2, // Lower temperature for more accuracy in extraction
      },
    });

    const text = response.text;

    if (!text) {
      console.warn("Empty response or safety filter triggered");
      const fallbackMessages = {
        uz: "Kechirasiz, bu savol bo'yicha ma'lumot topa olmadim yoki xavfsizlik filtri to'sib qo'ydi.",
        en: "Sorry, I couldn't find information for this question or it was blocked by a safety filter.",
        ru: "Извините, я не смог найти информацию по этому вопросу или ответ был заблокирован фильтром безопасности."
      };
      return fallbackMessages[language];
    }

    return text;
  } catch (error: any) {
    console.error("Gemini API Error Detail:", error);
    
    if (error?.message?.includes("404")) {
      return "Xatolik: Model topilmadi (404). Iltimos, boshqa savol berib ko'ring.";
    }
    if (error?.message?.includes("403")) {
      return "Xatolik: API kaliti bilan bog'liq muammo (403).";
    }
    if (error?.message?.includes("429")) {
      return "Juda ko'p so'rov yuborildi. Iltimos, 1 daqiqa kutib turing.";
    }
    
    const generalErrors = {
      uz: "Afsuski, hozircha javob bera olmayman. Iltimos, birozdan so'ng qayta urinib ko'ring.",
      en: "Unfortunately, I can't answer right now. Please try again in a moment.",
      ru: "К сожалению, я не могу ответить прямо сейчас. Попробуйте еще раз через минуту."
    };
    
    return generalErrors[language];
  }
}
