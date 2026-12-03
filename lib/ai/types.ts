// What every AI provider is given. It must answer with JSON that follows `schema`.
export interface AiRequest {
  system: string;
  input: string;
  schema: unknown; // JSON Schema
}
