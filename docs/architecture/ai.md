# Hiravo — AI Architecture & Human-In-The-Loop Specification

> Phase 0 Architectural Contract: Provider-agnostic AI interfaces, prompt templates, match scoring, and decision auditing.

---

## 1. Core AI Principles

1. **Strictly Human-In-The-Loop**: AI never makes autonomous hiring decisions. AI outputs (match scores, resume summaries, job description drafts, interview questions) are rendered as *recommendations*. A human recruiter or hiring manager must explicitly review and accept/edit/reject.
2. **Provider-Agnostic Port**: Core domain logic depends only on `AiServicePort`. Adapters exist for Anthropic (Claude), OpenAI (GPT-4o), Google Gemini, and an in-memory `MockAiAdapter` for offline testing.
3. **Auditability**: Every AI inference is stored in `ai_audit_logs` with model version, token usage, latency, input preview, output text, and the human user's eventual action (`accepted`, `rejected`, `edited`).

---

## 2. AI Capabilities

```mermaid
flowchart LR
    subgraph Inputs
        RESUME["Candidate Resume PDF"]
        JD["Job Requirements & Title"]
    end

    subgraph AI Processing
        SUMMARY["1. Structured Resume Parsing & Summary"]
        MATCH["2. Candidate-to-Job Match Score (0-100)"]
        GEN_JD["3. Job Description Generator"]
        QUESTIONS["4. Suggested Interview Questions"]
    end

    subgraph Output & Audit
        HUMAN["Recruiter / Hiring Manager Review"]
        AUDIT[("AI Audit Log & Human Disposition")]
    end

    RESUME --> SUMMARY
    SUMMARY --> MATCH
    JD --> MATCH
    JD --> GEN_JD
    JD --> QUESTIONS
    SUMMARY --> QUESTIONS

    MATCH --> HUMAN
    GEN_JD --> HUMAN
    QUESTIONS --> HUMAN

    HUMAN --> AUDIT
```

### 1. Resume Summary & Extraction
- **Input**: Raw text from parsed PDF resume.
- **Output**: JSON schema containing `skills`, `years_of_experience`, `highest_education`, `work_history`, and a 3-bullet executive summary.

### 2. Candidate-to-Job Match Scoring
- **Input**: Extracted candidate profile + Job requirements.
- **Output**:
  ```json
  {
    "score": 87,
    "confidence": 0.92,
    "summary": "Strong backend systems experience with PostgreSQL and distributed queues; lacks enterprise Kubernetes production experience.",
    "strengths": [
      "7+ years TypeScript/Node.js backend development",
      "Demonstrated experience designing PostgreSQL schemas with RLS",
      "Prior ATS / HRTech industry experience"
    ],
    "gaps": [
      "No direct Golang experience mentioned in recent projects"
    ],
    "recommendation": "advance_to_screen"
  }
  ```

### 3. Job Description Generator
- **Input**: Job title, seniority, department, bulleted key responsibilities.
- **Output**: Inclusive, bias-free, structured job description formatted in clean HTML.

### 4. Tailored Interview Question Suggestions
- **Input**: Candidate resume gaps + job scorecard criteria.
- **Output**: 5 targeted behavioral and technical questions with rubrics evaluating specific candidate ambiguities.

---

## 3. Provider-Agnostic Interface (`packages/ai`)

```typescript
export interface AiCompletionOptions {
  temperature?: number;
  maxTokens?: number;
  jsonSchema?: Record<string, unknown>;
}

export interface AiServicePort {
  generateText(prompt: string, options?: AiCompletionOptions): Promise<string>;
  generateStructured<T>(prompt: string, schema: z.ZodSchema<T>, options?: AiCompletionOptions): Promise<T>;
  generateEmbedding(text: string): Promise<number[]>;
}
```

This ensures that swapping between OpenAI, Claude 3.5 Sonnet, or Gemini 1.5 Pro requires zero modifications to the hiring business logic.
